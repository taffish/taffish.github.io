import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {archive,descriptor,json,mock} from '../tests/fixtures.mjs';
import {members} from './zip.mjs';

const release='1.0-r1',rows=[['alpha',release,'catalog'],['beta',release,true],['gamma',release]];
const row=(f,name='alpha')=>f.index.packages[name].versions[release];
const asset=f=>row(f).interface;
const update=f=>{f.index.interface_source.manifest=descriptor(json(f.manifest),'catalog.json')};
test('one pointer, no per-app discovery or mutable fallback, branch/tag/release all use the pin',async()=>{
  for(const [ref,version] of [['refs/heads/main',null],['refs/tags/v1','v1'],['refs/tags/v2','v2']]){
    const f=mock(rows);
    Object.assign(f.index.interface_source,{ref,version});
    const d=await f.run();
    assert.equal(d.entries.size,2);assert.equal(d.stats.requests,5);
    assert.deepEqual([...d.packageStates.values()].map(x=>x.state),['catalog','bundled','missing']);
    assert.equal(d.entries.get('alpha/'+release).origin,'catalog');
    assert.equal(d.entries.get('beta/'+release).origin,'package');
    assert(!f.urls.some(x=>x.includes('/gamma/')));
    for(const url of f.urls.slice(1))assert.match(url,/^https:\/\/raw\.githubusercontent\.com\/taffish\/[\w-]+\/[a-f0-9]{40}\//);
  }
});

test('Index selects one binding even if both sources exist, never fetch an alternative',async()=>{
  const x=mock(rows),b=asset(x),r=row(x);
  const bytes=members(x.assets.get(b.path),2).get('interface.cwl');
  x.assets.set(r.source.commit,bytes);
  r.interface={source:'bundled',revision:1,...descriptor(bytes,'docs/interface.cwl')};
  const data=await x.run();
  assert.equal(data.entries.get('alpha/'+release).origin,'package');
  assert(!x.urls.some(url=>url.endsWith('.zip')));
  r.interface.sha256='e'.repeat(64);
  await assert.rejects(x.run(),/Conflicting/);
  r.interface=null;
  await assert.rejects(x.run(),/omitted a listed release/);
});
test('an absent field is unknown, not null; conflicts and unavailable sources never fall back to a different release',async()=>{
  const f=mock(rows);
  delete row(f).interface;
  row(f,'beta').interface={status:'conflict'};
  const d=await f.run();
  assert.deepEqual([...d.packageStates.values()].map(x=>x.state),['unknown','conflict','missing']);
  assert.equal(d.entries.size,0);
  assert.equal(f.urls.length,3);
  const bad=mock(rows);
  await assert.rejects(bad.run({fetcher:u=>u.endsWith('.zip')?new Response(null,{status:404}):bad.fetcher(u)}),/404/);
  assert(!bad.urls.some(x=>x.includes('/alpha/')));
});
test('manifest and member lengths, hashes and revision must agree independently',async()=>{
  const cases=[
    x=>x.index.interface_source.manifest.bytes++,
    x=>asset(x).sha256='e'.repeat(64),
    x=>asset(x).members['review.json'].bytes++,
    x=>asset(x).members['interface.cwl'].sha256='b'.repeat(64),
    x=>asset(x).revision++,
    x=>asset(x).path='../interface.zip',
    x=>row(x,'beta').source.commit='e'.repeat(40),
    x=>row(x,'beta').interface.path='docs/other.cwl',
    x=>row(x,'beta').interface.revision++,
    x=>x.index.interface_source.repository='https://github.com/else/invalid',
    x=>x.index.interface_source.commit='main',
    x=>x.index.interface_source.committed_at='2026-02-31T12:00:00Z',
    x=>x.index.interface_source.ref='refs/heads/other',
    x=>x.index.interface_source.version='v1',
    x=>Object.assign(x.index.interface_source,{ref:'refs/tags/../v1',version:'../v1'}),
    x=>x.index.counts.versions++,
    x=>{x.manifest.entries.push(x.manifest.entries[0]);update(x)},
    x=>{x.manifest.entries[0].source.commit='c'.repeat(40);update(x)},
    x=>{x.manifest.entries[0].interface.bytes++;update(x)},
    x=>{const z=x.assets.get(asset(x).path);z[81]^=1},
    x=>{const b=x.assets.get(row(x,'beta').source.commit);b[10]^=1}
  ];
  for(const mutate of cases){
    const f=mock(rows);
    mutate(f);await assert.rejects(f.run(),String(mutate));
  }
});

test('content remains authoritative even with matching byte counts and hashes',async()=>{
  for(const doc of [{'taffish:profile':'help-v1-draft5'},{'taffish:status':'pending'},
      {'taffish:baseLanguage':'zh'},{'taffish:revision':2},{'taffish:app':{appName:'beta'}}]){
    for(const source of ['catalog',true]){
      await assert.rejects(mock([['alpha',release,source]],undefined,{doc}).run());
    }
  }
  for(const review of [{source:{commit:'2'.repeat(40)}},{interface:{sha256:'a'.repeat(64)}},{description_revision:5},{attribution:undefined}]){
    const f=mock(rows,undefined,{review});
    await assert.rejects(f.run());
  }
});
test('zip: only the two declared members; reject extras, traversal, duplicate entries, truncated, tampered and inflated data',()=>{
  const a=['interface.cwl',json({x:1})],b=['review.json',json({x:2})];
  const ok=archive([a,b]);
  assert.deepEqual(members(ok,2).get(a[0]),a[1]);
  for(const rows of [[a,a],[a,b,a],[b,a],[['../file',a[1]],b]])assert.throws(()=>members(archive(rows),2));
  for(const i of [0,14,26,28,30,46,ok.length-1,ok.length-9]){
    const bad=Buffer.from(ok);bad[i]^=1;assert.throws(()=>members(bad,2));
  }
  assert.throws(()=>members(ok.subarray(0,ok.length-5),2));
  assert.throws(()=>members(Buffer.alloc(8*1024**2+1),2));
});
test('warm cache rechecks immutable assets; repair corruption and retry a transient response',async t=>{
  const cacheDir=mkdtempSync(join(tmpdir(),'hub-pins-'));
  t.after(()=>rmSync(cacheDir,{recursive:true}));
  const f=mock(rows);
  let fail=true;
  const cold=await f.run({cacheDir,fetcher:url=>{
    if(url.endsWith('.zip')&&fail){fail=false;return new Response(null,{status:503,headers:{'retry-after':'0'}})}
    return f.fetcher(url);
  }});
  assert.equal(cold.stats.requests,6);
  const warm=await f.run({cacheDir});
  assert.equal(warm.stats.hits,3);assert.equal(warm.stats.requests,2);
  writeFileSync(join(cacheDir,'sources-v2','test',asset(f).sha256),Buffer.alloc(asset(f).bytes));
  const repaired=await f.run({cacheDir});
  assert.equal(repaired.stats.cacheRepairs,1);assert.equal(repaired.stats.requests,3);
});
