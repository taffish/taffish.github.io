// Offline CI rehearsal: obtain the same bytes and pin as the real build, then
// exercise publication decisions in a disposable directory with no Pages writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {urlFor} from '../ingest/transport.mjs';
import {root,sha} from '../common.mjs';
import {collect,probeIndex} from '../ingest/index.mjs';
import {publishLocal} from '../pipeline.mjs';
import {decide,probe} from '../pages.mjs';
import {retained} from '../portal/retained.mjs';
import {mock} from './fixtures.mjs';
const workspace=fs.mkdtempSync(join(tmpdir(),'hub-ci-'));
const current=fs.realpathSync('dist-approved');
const pinned=JSON.parse(fs.readFileSync(join(current,'build-receipt.json')));
const read=key=>fs.readFileSync(join(root,'.work/inputs/sources-v2/github',key));
const report={checkOnly:true,results:[],source:pinned.index_commit};
const stamp=Date.now();
try{
  const index=read(pinned.index_sha256);
  assert.equal(sha(index),pinned.index_sha256);
  const obj=JSON.parse(index),src=obj.interface_source;
  const requests=new Map([[urlFor(src.repository,src.commit,src.manifest.path),src.manifest.sha256]]);
  for(const pkg of Object.values(obj.packages))for(const v of Object.values(pkg.versions)){
    const b=v.interface;if(!b)continue;
    const origin=b.source==='catalog'?src:{repository:v.repository_url,commit:v.source.commit};
    requests.set(urlFor(origin.repository,origin.commit,b.path),b.sha256);
  }
  const data=await collect({commit:pinned.index_commit,fetcher:async url=>{
    if(url.endsWith('/'+pinned.index_commit+'/index/index.json'))return new Response(index);
    assert(requests.has(url),'Unpinned request '+url);
    return new Response(read(requests.get(url)));
  }});
  data.retained=retained(join(root,'public'));
  const run=async(label,x,remote)=>{
    const t=Date.now(),r=await publishLocal(x,{mode:'github',workspace});
    const {deploy}=await decide({site:r.site,seen:x.indexCommit,latest:async()=>x.indexCommit,
      read:async()=>remote?Response.json(remote):new Response(null,{status:404})});
    report.results.push({label,deploy,unchanged:r.unchanged,rebuilt:r.rebuilt.length,reused:r.reused.length,
      apps:r.receipt.apps,versions:r.receipt.versions,bound:r.receipt.help,uses:r.receipt.ai.uses,
      payload:r.check.hash,elapsedMs:Date.now()-t,files:r.check.files});
    console.log(report.results.at(-1));return {...r,deploy};
  };

  const first=await run('absent site',data,null);
  assert(first.deploy&&!first.unchanged);
  assert.deepEqual(first.receipt.coverage,pinned.coverage);
  assert.equal(first.receipt.discovery.local,false);
  const time={...data,indexCommit:'4'.repeat(40),index:{...data.index,generated_at:'2035-01-01T00:00:00Z'}};
  const gate=async snapshot=>{
    const notes=[];
    const flags=await probe({ENABLED:'true',GITHUB_REPOSITORY:'taffish/taffish.github.io',GITHUB_REF:'refs/heads/main',
      GITHUB_EVENT_NAME:'schedule'},{latest:async()=>snapshot.indexCommit,read:async()=>Response.json(first.receipt),
      fingerprint:commit=>probeIndex(commit,{fetcher:async()=>Response.json(snapshot.index)}),note:m=>notes.push(m)});
    (report.probes??=[]).push({...flags,notes});
    return flags.refresh;
  };
  assert(!await gate(data));
  assert(!await gate(time));
  const repeat=await run('timestamp alone',time,first.receipt);
  assert(!repeat.deploy&&repeat.unchanged);
  const next=mock([['hub-test-fixture','1.0-r1','catalog']],'5'.repeat(40));
  const fake=await next.run(),key='hub-test-fixture';
  const combined=structuredClone(data.index);
  combined.packages[key]=fake.index.packages[key];
  combined.counts.versions++;combined.counts.packages++;
  // A publisher may release an App first. Keep its source identical in the
  // later catalog-only revisions and replay the real source list around it.
  const version='1.0-r1',initial=structuredClone(combined);
  const published=initial.packages[key].versions[version];
  published.interface=null;
  const catalogAbsent=await collect({commit:'5'.repeat(40),fetcher:async url=>{
    if(url.endsWith('/index/index.json'))return Response.json(initial);
    assert(requests.has(url));return new Response(read(requests.get(url)));
  }});
  catalogAbsent.retained=data.retained;
  assert(await gate(catalogAbsent));
  const inspect=(site,rev)=>{
    const get=p=>fs.readFileSync(join(site,p),'utf8');
    const row=JSON.parse(get('ai/'+key+'/index.json')).versions[0];
    assert.equal(row.source_commit,published.source.commit);
    assert.equal(row.status,rev?'catalog':'missing');
    assert.equal(row.revision,rev||undefined);
    assert.equal(!!row.lookup,!!rev);
    assert.equal(fs.existsSync(join(site,'data',key,version,'interface.cwl.gz')),!!rev);
    for(const lang of ['zh','en']){
      assert(get(lang+'/browse/index.html').includes(key));
      assert(get(lang+'/apps/'+key+'/'+version+'/index.html').includes(key));
    }
    assert(get('assets/search/meta.js').includes('"'+key+'"'));
  };
  const basic=await run('new App without a descriptor',catalogAbsent,first.receipt);
  assert(basic.deploy&&!basic.unchanged);
  assert.deepEqual(basic.rebuilt,[key]);assert.equal(basic.reused.length,pinned.apps);
  assert.equal(basic.receipt.help,pinned.help);
  inspect(basic.site,0);
  const supplement=async(record,ref,generation,corrupt=false)=>{
    const manifest=JSON.parse(read(src.manifest.sha256));
    const app=record.index.packages[key],entry=record.manifest.entries[0];
    manifest.entries.push(entry);
    const bytes=Buffer.from(JSON.stringify(manifest));
    const index=structuredClone(initial);
    index.packages[key]=app;
    index.interface_source={...src,commit:generation,manifest:{path:'catalog.json',bytes:bytes.length,sha256:sha(bytes)}};
    const snapshot=await collect({commit:ref,fetcher:async url=>{
      if(url.endsWith('/'+ref+'/index/index.json'))return Response.json(index);
      if(url===urlFor(src.repository,generation,'catalog.json'))return new Response(bytes);
      if(url===urlFor(src.repository,generation,entry.archive.path)){
        const zip=Buffer.from(record.assets.get(entry.archive.path));
        if(corrupt)zip[0]^=1;
        return new Response(zip);
      }
      const original=url.replace('/'+generation+'/','/'+src.commit+'/');
      assert(requests.has(original));return new Response(read(requests.get(original)));
    }});
    snapshot.retained=data.retained;return snapshot;
  };
  const updated=await supplement(next,'6'.repeat(40),'3'.repeat(40));
  const diff=await run('catalog added to same release',updated,basic.receipt);
  inspect(diff.site,1);
  assert(diff.deploy&&!diff.unchanged);
  assert.deepEqual(diff.rebuilt,[key]);
  assert.equal(diff.reused.length,pinned.apps);
  assert.equal(diff.receipt.help,pinned.help+1);
  assert.equal(diff.receipt.ai.uses,pinned.ai.uses+1);
  const revised=mock([[key,version,'catalog','Fixture',2]],'7'.repeat(40));
  const transaction=bad=>supplement(revised,'7'.repeat(40),'8'.repeat(40),bad);
  const stable=()=>sha(fs.readFileSync(join(diff.site,'build-receipt.json')));
  const before=stable();
  await assert.rejects(transaction(true),/Digest mismatch/);
  assert.equal(stable(),before);
  report.corruptUpdateRetained=true;
  const correct=await transaction(false);
  const fixed=await run('rev-2 on same App and version',correct,diff.receipt);
  inspect(fixed.site,2);
  assert(fixed.deploy&&!fixed.unchanged);
  assert.deepEqual(fixed.rebuilt,[key]);assert.equal(fixed.reused.length,pinned.apps);
  assert.equal(fixed.receipt.help,diff.receipt.help);
  const retry=await run('prior deployment never arrived',correct,diff.receipt);
  assert(retry.deploy&&retry.unchanged);
  const caughtUp=await run('published receipt now matches',correct,fixed.receipt);
  assert(!caughtUp.deploy&&caughtUp.unchanged);
  assert.equal(fs.realpathSync('dist-approved'),current);
  report.passed=true;
}finally{
  const target=join(root,'evidence','rehearsal-'+stamp+'.json');
  fs.mkdirSync(join(root,'evidence'),{recursive:true});
  fs.writeFileSync(target,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(target);
  fs.rmSync(workspace,{recursive:true});
}
