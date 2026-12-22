import test from 'node:test';
import assert from 'node:assert/strict';
import {source,json} from './fixtures.mjs';
import fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {publishLocal,readJSON} from '../pipeline.mjs';
import {verify} from '../verify.mjs';
import {decide} from '../pages.mjs';

const a='a'.repeat(40), b='b'.repeat(40), c='c'.repeat(40), d='d'.repeat(40);
const version='1.0.0-r1';
const base=[['fixture',version,true],['helper',version]];
function scratch(t){
  const path=fs.mkdtempSync(join(tmpdir(),'forge-test-'));
  t.after(()=>fs.rmSync(path,{recursive:true}));
  return path;
}
test('publish, skip timestamp, version addition, retirement, full parity and repair',async t=>{
  const workspace=scratch(t),mode='approved';
  const run=async (items,ref)=>publishLocal(await source(items,ref),{mode,workspace});
  const first=await run(base,a);
  assert.equal(first.receipt.bundled,1);
  assert.equal(first.receipt.help,1);
  assert.equal(first.receipt.v1,1);
  assert.equal(first.receipt.ai.missing,1);
  const repeat=await run(base,b);
  await assert.rejects(decide({site:repeat.site}),/Local builds/);
  assert.equal(repeat.site,first.site);assert(repeat.unchanged);
  const next=[...base,['helper','2.1-r2',true],['addition',version]];
  const delta=await run(next,c);
  assert.deepEqual(delta.rebuilt,['helper','addition']);
  assert.deepEqual(delta.reused,['fixture']);
  const clean=await publishLocal(await source(next,c),{mode,workspace:scratch(t)});
  assert.deepEqual(delta.check,clean.check);
  const retired=await run([base[1]],d);
  assert(!fs.existsSync(join(retired.site,'ai/fixture')));
  assert(!fs.existsSync(join(retired.site,'data/helper/2.1-r2')));
  const state=readJSON(join(retired.site,'../state.json'));
  fs.writeFileSync(join(retired.site,'llms.txt'),'invalid');
  assert.throws(()=>verify(retired.site,state),/Corrupt output/);
  const repaired=await run([base[1]],d);
  assert(!repaired.unchanged);assert.deepEqual(retired.check,repaired.check);
});

test('new App → first guide → pinned newer revision → withdrawn, without stale links',async t=>{
  const workspace=scratch(t);
  const next=async (kind,rev,ref)=>{
    const data=await source([...base,['fresh',version,kind,'New utility',rev]],ref,{catalog:ref});
    const out=await publishLocal(data,{mode:'approved',workspace});
    const {site}=out;
    assert.deepEqual(out.rebuilt.filter(a=>a!=='fixture'&&a!=='helper'),['fresh']);
    const item=readJSON(join(site,'ai/fresh/index.json')).versions[0];
    assert.equal(item.revision,kind?rev:undefined);
    assert.equal(item.binding,kind==='catalog'?'catalog':kind?'bundled':null);
    assert.equal(fs.existsSync(join(site,'ai/fresh/'+version+'/lookup.json')),!!kind);
    assert.equal(fs.existsSync(join(site,'data/fresh/'+version+'/interface.cwl.gz')),!!kind);
    assert.equal(fs.existsSync(join(site,'data/fresh/'+version+'/review.json')),kind==='catalog');
    for(const lang of ['en','zh']){
      for(const path of ['apps/fresh/'+version+'/index.html','browse/index.html'])
        assert.match(fs.readFileSync(join(site,lang,path),'utf8'),/fresh/);
    }
    const meta=fs.readFileSync(join(site,'assets/search/meta.js'),'utf8');
    assert(meta.includes('"fresh"'));
    assert.equal(out.receipt.ai.uses,kind?2:1);
    return out;
  };
  await next(false,0,a);
  const bundle=await next(true,1,b);
  assert.deepEqual(bundle.reused,['fixture','helper']);
  const fix=await next('catalog',2,c);
  assert.deepEqual(fix.rebuilt,['fresh']);
  const latest=await next('catalog',3,d);
  const full=await publishLocal(await source([...base,['fresh',version,'catalog','New utility',3]],d,{catalog:d}),
    {mode:'approved',workspace:scratch(t)});
  assert.deepEqual(latest.check,full.check);
  await next(false,0,'1'.repeat(40));
});
test('failed generation or a racing update preserves last valid site; candidates are local only',async t=>{
  const workspace=scratch(t),mode='approved',data=await source(base);
  const first=await publishLocal(data,{workspace,mode});
  const changed=await source([base[0]],d);
  await assert.rejects(publishLocal(changed,{workspace,mode,confirm:async()=>a}),/Stale Index/);
  const bad=await source(base);
  bad.index.packages.fixture.latest=null;
  bad.entries.get('fixture/'+version).bytes=Buffer.from('invalid');
  await assert.rejects(publishLocal(bad,{workspace,mode}));
  assert.equal(fs.realpathSync(join(workspace,'dist-approved')),fs.realpathSync(first.site));
  await assert.rejects(publishLocal({...data,preview:true},{workspace,mode:'github'}));
});
test('CI output is a verified real directory; repeated check keeps deployment retryable',async t=>{
  const workspace=scratch(t),mode='github';
  const x=await publishLocal(await source(base),{workspace,mode});
  assert(!x.receipt.localOnly&&!x.receipt.preview);
  assert.equal(fs.realpathSync(x.site),join(fs.realpathSync(workspace),'.work/github/current/site'));
  const y=await publishLocal(await source(base),{workspace,mode});
  assert(y.unchanged);
  const plan=(status,receipt,ref=a)=>decide({site:y.site,seen:a,read:async()=>new Response(JSON.stringify(receipt),{status}),latest:async()=>ref});
  assert((await plan(404,{})).deploy);
  assert((await plan(200,{...x.receipt,payload_sha256:'mismatch'})).deploy);
  assert((await plan(200,{...x.receipt,index_content_sha256:undefined})).deploy);
  assert((await plan(200,{...x.receipt,coverage:{}})).deploy);
  assert(!(await plan(200,x.receipt)).deploy);
  await assert.rejects(plan(503,{}),/Unable to verify/);
  await assert.rejects(plan(200,x.receipt,d),/Index changed/);
  const z=await publishLocal(await source([base[0]],c),{workspace,mode});
  assert.equal(z.receipt.apps,1);
  assert.deepEqual(z.reused,['fixture']);
});
test('snapshot pointer rotation refreshes provenance without rewriting unchanged AI books',async t=>{
  const workspace=scratch(t),mode='approved';
  const move=async commit=>publishLocal(await source([['fixture',version,'catalog'],base[1]],commit,{catalog:commit}),{workspace,mode});
  const one=await move(a);
  const two=await move(c);
  assert.deepEqual(two.rebuilt,[]);
  for(const app of ['fixture','helper']){
    const previous=readJSON(join(one.site,'ai',app,'index.json')).versions[0];
    const current=readJSON(join(two.site,'ai',app,'index.json')).versions[0];
    assert.equal(current.worksheet,previous.worksheet);
    const sheet=readJSON(join(two.site,'ai',app,current.worksheet));
    assert.equal(sheet.build.catalog,c);
    assert.equal(sheet.build.input_sha256,two.receipt.input_sha256);
    assert.notEqual(sheet.build.input_sha256,one.receipt.input_sha256);
  }
  assert.equal(readJSON(join(two.site,'data/fixture/'+version+'/provenance.json')).generation,c);
  assert.notEqual(one.check.hash,two.check.hash);
  fs.writeFileSync(join(two.site,'data/fixture/'+version+'/interface.cwl.gz'),'damaged cache');
  const repaired=await move(d);
  assert.deepEqual(repaired.rebuilt,['fixture']);
});

test('new builds reject absent or misdirected shortcuts, stale or filled records before file hash checks',async t=>{
  const {site}=await publishLocal(await source(base),{workspace:scratch(t),mode:'approved'});
  const state=readJSON(join(site,'../state.json'));
  const file=join(site,'ai/helper/index.json'),app=readJSON(file),row=app.versions[0];
  assert.equal(row.status,'missing');
  assert.equal(row.lookup,null);
  assert.equal(row.worksheet,'../../data/helper/'+version+'/record.json');
  const path=join(site,'ai/helper',row.worksheet),record=readJSON(path);
  const reject=(target,value,pattern)=>{
    const original=fs.readFileSync(target);
    try{
      fs.writeFileSync(target,json(value));
      assert.throws(()=>verify(site,state),pattern);
    }finally{fs.writeFileSync(target,original)}
  };
  for(const worksheet of [undefined,'../../data/fixture/'+version+'/record.json'])
    reject(file,{...app,versions:[{...row,worksheet}]},/Missing or wrong worksheet/);
  reject(path,{...record,build:{...record.build,input_sha256:'stale'}},/stale/);
  reject(path,{...record,reference:{...record.reference,version:'wrong-r2'}},/wrong-r2/);
  reject(path,{...record,local_only:{...record.local_only,objective:false}},/helper\//);
  verify(site,state);
});
