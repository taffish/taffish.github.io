// Read exactly the binding selected by one immutable Index. Never infer a replacement.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {members} from './zip.mjs';
import {open,urlFor,descriptor,checked,oid} from './transport.mjs';
import {parseJSON} from '../runtime/v1/binding.mjs';
import {model} from '../runtime/v1/model.mjs';
import {contentDigest} from '../common.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const utf8=new TextDecoder('utf8',{fatal:true,ignoreBOM:true});
const json=b=>JSON.parse(utf8.decode(b));
const strict=b=>parseJSON(utf8.decode(b));
const id=r=>r.app+'/'+r.version;
const one=(map,row)=>{
  assert.ok(!map.has(id(row)),'Duplicate identity '+id(row));
  map.set(id(row),row);
};
function anchor(a){
  const {app,version_id:version,command,repository,source:{commit}}=a;
  assert.match(app,/^[a-zA-Z0-9_][a-zA-Z0-9._-]*$/);
  assert.match(version,/^[A-Za-z0-9][A-Za-z0-9._+-]*-r[1-9][0-9]*$/);
  assert.match(repository,/^https:\/\/github\.com\/taffish\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/);
  assert.match(commit,/^[0-9a-f]{40}$/);
  assert.equal(command,'taf-'+app);
  return {app,version,repository,command,commit};
}
function identity(row,expected){
  for(const key of ['app','version','repository','command','commit'])
    assert.equal(row[key],expected[key],id(row)+' '+key);
}
function indexRecords(index){
  assert.equal(index.schema_version,'taffish.index/v1');
  assert.equal(index.organization,'taffish');
  const rows=new Map();
  for(const [app,pkg] of Object.entries(index.packages)){
    assert.equal(app,pkg.name);
    for(const [version,v] of Object.entries(pkg.versions)){
      assert.equal(v.name,app);
      assert.equal(v.version_id,version);
      assert.equal(pkg.repository_url,v.repository_url);
      assert.equal(v.source.repository,v.repository_url.slice('https://github.com/'.length));
      assert.equal(pkg.command.name,v.command.name);
      one(rows,anchor({app,version_id:version,source:v.source,repository:v.repository_url,command:v.command.name}));
    }
  }
  assert.equal(index.counts.packages,Object.keys(index.packages).length);
  assert.equal(index.counts.versions,rows.size);
  assert.ok(rows.size,'Empty Index');
  return rows;
}

function absent(v){
  if(!Object.hasOwn(v,'interface'))return 'unknown';
  const i=v.interface;
  if(i===null)return 'missing';
  if(i?.status){
    assert.deepEqual(Object.keys(i),['status']);
    assert(['unknown','conflict'].includes(i.status));
    return i.status;
  }
  assert(['bundled','catalog'].includes(i?.source),'Invalid binding');
  return null;
}
export function document(base,origin,bytes,review=null,expected={}){
  const doc=strict(bytes);
  const profile=doc['taffish:profile'],revision=doc['taffish:revision'];
  assert.equal(profile,'help-v1');
  assert.equal(doc['taffish:status'],'ready');
  assert.equal(doc['taffish:baseLanguage'],'en');
  assert.equal(doc.cwlVersion,'v1.2');
  assert.equal(doc.$namespaces.taffish,'https://taffish.com/ns/cwl#');
  assert(Number.isSafeInteger(revision)&&revision>0&&revision===expected.revision,'Wrong revision');
  const {repository,app,version,command}=base;
  assert.deepEqual({...doc['taffish:app']},{repository,command,version,appName:app});
  assert.equal(origin==='catalog',!!review);
  model(doc);
  const sha256=sha(bytes);
  if(review){
    const r=strict(review);
    identity(anchor(r),base);
    assert.equal(r.description_revision,revision);
    assert.equal(r.interface.sha256,sha256);
    for(const name of ['verification','limitations','attribution'])assert(Object.hasOwn(r,name),'Missing review '+name);
  }
  return {...base,profile,revision,sha256,bytes,review,reviewSha256:review?sha(review):null,origin};
}
const M=1024**2;
const fields=(object,names)=>assert.deepEqual(Object.keys(object).sort(),names.split(' ').sort(),'Unexpected fields');
function validateCatalogRow(e){
  fields(e,'repository app version_id command source description_revision interface review archive');
  fields(e.source,'commit');
  const base=anchor(e),rev=e.description_revision;
  assert(Number.isSafeInteger(rev)&&rev>0,'Invalid catalog revision');
  const dir=e.archive.path.slice(0,-'interface.zip'.length);
  assert(/^entries\/(?:[a-zA-Z0-9][a-zA-Z0-9_.-]*\/){3,}[\w.+-]+\/rev-[1-9]\d*\/$/.test(dir));
  assert(dir.endsWith('/'+id(base)+'/rev-'+rev+'/'),'Wrong catalog directory');
  for(const [d,name] of [[e.interface,'interface.cwl'],[e.review,'review.json'],[e.archive,'interface.zip']]){
    fields(d,'path bytes sha256');descriptor(d,name==='interface.zip'?8*M:32*M);
    assert.equal(d.path,dir+name);
  }
  return id(base);
}
async function registry(s,io){
  if(s===undefined)return {catalog:null,byPath:new Map(),byId:new Map()};
  assert.equal(s.repository,'https://github.com/taffish/interface-catalog');
  assert.equal(s.profile,'help-v1');assert.equal(s.schema_version,2);
  oid(s.commit);
  if(s.ref==='refs/heads/main')assert.equal(s.version,null);
  else{
    assert.match(s.ref,/^refs\/tags\/[a-zA-Z0-9][a-zA-Z0-9._+/-]*$/);
    assert(!s.ref.includes('..')&&s.ref.split('/').every(k=>k&&!k.startsWith('.')&&!k.endsWith('.')&&!k.endsWith('.lock')));
    assert.equal(s.version,s.ref.slice(10),'Tag and catalog version disagree');
  }
  assert.match(s.committed_at,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(new Date(s.committed_at).toISOString(),s.committed_at.slice(0,-1)+'.000Z');
  assert.equal(s.manifest.path,'catalog.json');
  const b=await io.asset(s.repository,s.commit,s.manifest,16*M);
  const m=strict(b);fields(m,'schema_version profile entries');
  assert(m.schema_version===2&&m.profile==='help-v1'&&Array.isArray(m.entries),'Invalid catalog');
  const byPath=new Map(),byId=new Map();
  for(const e of m.entries){
    const key=validateCatalogRow(e);
    assert(!byId.has(key)&&!byPath.has(e.archive.path),'Ambiguous catalog entry '+key);
    byId.set(key,e);byPath.set(e.archive.path,e);
  }
  return {catalog:{...s,generation:s.commit,manifestSha256:s.manifest.sha256,
    manifestUrl:urlFor(s.repository,s.commit,s.manifest.path)},byPath,byId};
}
function match(entry,binding,base){
  assert(entry,'Unlisted ZIP');
  identity(anchor(entry),base);
  assert.equal(entry.description_revision,binding.revision);
  const path=binding.path;
  const names=['interface.cwl','review.json'];
  assert.deepEqual(Object.keys(binding.members).sort(),names);
  const prefix=path.slice(0,-'interface.zip'.length);
  for(const [file,d,name] of [[entry.archive,binding,'interface.zip'],[entry.interface,binding.members[names[0]],names[0]],[entry.review,binding.members[names[1]],names[1]]]){
    descriptor(d,name==='interface.zip'?8*M:32*M);
    assert.deepEqual({...file},{path:prefix+name,bytes:d.bytes,sha256:d.sha256},'Index/manifest disagreement');
  }
}

async function load(base,b,io,{catalog,byPath}){
  if(b.source==='bundled'){
    assert.equal(b.path,'docs/interface.cwl');
    const bytes=await io.asset(base.repository,base.commit,b,32*M);
    return {...document(base,'package',bytes,null,b),interfacePath:b.path};
  }
  const entry=byPath.get(b.path);
  match(entry,b,base);
  const zip=await io.asset(catalog.repository,catalog.commit,b,8*M);
  const files=members(zip,2),get=n=>checked(files.get(n),b.members[n]);
  return {...document(base,'catalog',get('interface.cwl'),get('review.json'),b),
    archive:{path:b.path,bytes:b.bytes,sha256:b.sha256},
    interfacePath:entry.interface.path,reviewPath:entry.review.path};
}
export const head=(options={})=>open(options).head();
export async function probeIndex(commit,options={}){
  const raw=await open(options).index(oid(commit));
  strict(raw);
  const index=json(raw);
  indexRecords(index);
  return contentDigest(index);
}
export async function collect(options={}){
  const {parallel=4}=options,io=open(options);
  assert(Number.isSafeInteger(parallel)&&parallel>=1&&parallel<=16);
  const indexCommit=oid(options.commit??await io.head());
  const raw=await io.index(indexCommit);strict(raw);
  const index=json(raw),rows=indexRecords(index),snapshot=await registry(index.interface_source,io);
  const requests=[],packageStates=new Map(),failures=[];
  for(const [key,base] of rows){
    const v=index.packages[base.app].versions[base.version],state=absent(v);
    packageStates.set(key,{state:state??v.interface.source,commit:base.commit});
    // The Hub never chooses a different source. Reject impossible combinations
    // instead of manufacturing a corrected binding locally.
    const listed=snapshot.byId.get(key);
    if(listed&&(state==='missing'||v.interface?.source==='bundled')){
      assert.notEqual(state,'missing','Index omitted a listed release '+key);
      identity(anchor(listed),base);
      const b=v.interface;
      assert(b.revision>listed.description_revision||
        b.revision===listed.description_revision&&b.sha256===listed.interface.sha256,
        'Conflicting or superseded bundled descriptor '+key);
    }
    if(!state)requests.push({key,base,b:v.interface});
  }
  let next=0;
  async function worker(){
    while(next<requests.length&&!failures.length){
      const row=requests[next++];
      try{row.x=await load(row.base,row.b,io,snapshot)}
      catch(e){failures.push(row.key+' '+e.message)}
    }
  }
  await Promise.all(Array.from({length:parallel},worker));
  if(failures.length)throw Error('Rejected Index binding: '+failures.join('; ').slice(0,800));
  const entries=new Map(requests.map(r=>[r.key,r.x]));
  return {index,indexSha:sha(raw),indexCommit,rows,catalog:snapshot.catalog,entries,packageStates,
    failures:[],handoffs:[],preview:false,stats:io.stats};
}
