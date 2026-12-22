import assert from 'node:assert/strict';
import test from 'node:test';
import {emitLookup,verifyLookup} from '../ai/identity.mjs';

function fixture(count=1){
  const v={app:'sample',version:'1.35-r1'},key=v.app+'/'+v.version;
  const item={version:v.version,lookup:v.version+'/lookup.json',profile:'help-v1',revision:1,
    sha256:'a'.repeat(64),source_commit:'c'.repeat(40),status:'package'};
  const refs=new Map(),uses=[],parameters=[],scenarios=[];
  for(let i=0;i<count;i++){
    const name='check.p'+(i+1)+'.md',digest=i===0?'264040b3ea19bfb0a06f5c92':String(i).padStart(24,'0');
    refs.set(name,'../../read/'+digest+'.md'); // From commands/ before packing.
    parameters.push({name,ids:[i?'field'+i:'settings'],records:[1]});
    scenarios.push({s:{key:'validate'+i}});
    uses.push(name); // Same target twice should yield only one hint.
  }
  const c={slug:'check',p:{id:'#check','taffish:form':{}},uses:scenarios,reading:{uses,parameters}};
  const pages=new Map(),json=()=>({app:v.app,versions:[item]});
  emitLookup({v,key,item,commands:[c]},refs,(path,body)=>{
    assert(Buffer.byteLength(body)<=16384);
    pages.set(path,JSON.parse(body));
  });
  return {pages,json};
}

test('shared path is a build-root hint; relative lookup survives mirrors and offline copies',()=>{
  const {pages,json}=fixture();
  const [[path,page]]=pages;
  const rel='../read/264040b3ea19bfb0a06f5c92.md',dest='/ai/sample/read/264040b3ea19bfb0a06f5c92.md';
  const record=page.entries[0];
  assert.equal(record.guide,'commands/check.md');
  assert.deepEqual(record.parameters[0],{guide:rel,ids:['settings'],records:[1]});
  assert.equal(record.uses.validate0,rel);
  assert.deepEqual(page.shared_paths,{[rel]:dest});
  for(const base of ['https://example.org/','https://example.org/mirror/hub/','file:///offline/hub/']){
    assert.equal(new URL(rel,base+path).href,new URL(dest.slice(1),base).href);
  }
  const verify=o=>verifyLookup(o,path,()=>{},json);
  verify(page);
  const {shared_paths,...legacy}=page;
  verify(legacy);
  for(const bad of [{},null,{...shared_paths,other:dest},{[rel]:'/ai/other/read/'+dest.split('/').at(-1)},
    {[rel]:'https://example.org'+dest},{[rel]:rel}])
    assert.throws(()=>verify({...page,shared_paths:bad}),/Shared lookup paths/);
});

test('shared hint budget paginates; only referenced destinations appear in each shard',()=>{
  const {pages,json}=fixture(400);
  assert(pages.size>2);
  const targets=new Set();
  for(const [path,page] of pages){
    const seen=new Set();
    verifyLookup(page,path,href=>{if(href.startsWith('../'))seen.add(href)},json);
    assert.deepEqual(new Set(Object.keys(page.shared_paths)),seen);
    if(page.next)assert(pages.has('ai/sample/1.35-r1/'+page.next));
    for(const href of seen)targets.add(href);
  }
  assert.equal(targets.size,400);
});
