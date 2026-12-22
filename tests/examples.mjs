// Rehearse the delivered editor in isolation. Never open a named file or run a command.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {sha} from '../common.mjs';
const name=process.argv[2]||'dist-approved',root=realpathSync(name);
const load=n=>import(pathToFileURL(join(root,'assets/v1/'+n+'.mjs')));
const {assess}=await load('engine');
const {parseJSON,numberText}=await load('binding'),{model}=await load('model');
const {draft,adopt,inspect}=await load('editor'),{terminal}=await load('shell');
const read=file=>readFileSync(join(root,file));
const info=JSON.parse(read('build-receipt.json')),stats={payload:info.payload_sha256,versions:0,examples:0,copyable:0,states:{},unavailable:{},limitations:{}};
const inc=(o,k)=>o[k]=(o[k]??0)+1;
stats.simulated={states:{},copyable:0,limitations:{}};
function mapResource(v,stem){
  if(!v||typeof v!=='object'||numberText(v)!==null)return v;
  if(Array.isArray(v))return v.map((x,i)=>mapResource(x,stem+'-'+i));
  if(v.class==='File'||v.class==='Directory')return {class:v.class,path:stem};
  return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,mapResource(x,stem+'-'+k)]));
}
for(const v of JSON.parse(read('versions.json')).versions.filter(v=>v.help)){
  const path='data/'+v.app+'/'+v.version+'/';
  const meta=JSON.parse(read(path+'provenance.json')),raw=gunzipSync(read(path+'interface.cwl.gz'));
  assert.equal(sha(raw),meta.interface_sha256);
  const {app,entries}=model(parseJSON(raw.toString()));
  stats.versions++;assert.equal(app.version,v.version);assert.equal(app.appName,v.app);
  for(const p of entries)for(const s of p['taffish:form'].scenarios)for(const example of s.examples??[]){
    const d=draft();adopt(d,p,example);
    const {report:r,errors,values}=inspect(d,p,s);
    assert.equal(Object.keys(errors).length,0);
    inc(stats.states,r.state);stats.examples++;
    const inputs=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,mapResource(value,'virtual-'+key)]));
    const mapped=assess(p,s,inputs,{pending:{},stdin:!!example.context?.stdin?.provided,interaction:s.interaction?.requires??[]});
    const proof=terminal(app,p,d,mapped);
    const sim=stats.simulated;
    inc(sim.states,mapped.state);
    if(proof.copy){sim.copyable++;assert.equal(mapped.state,'preview')}
    if(mapped.state!=='preview'){
      assert.equal(proof.text,'');assert(!proof.copy);
      inc(sim.limitations,[v.app,v.version,...mapped.diagnostics].join(' '));
    }
    const plan=terminal(app,p,d,r);
    if(plan.copy){
      stats.copyable++;
      assert.equal(r.state,'preview');assert(r.complete&&r.bindingComplete&&r.words);
      assert.equal(plan.text.split(' ')[0],app.command+'-v'+app.version);
    }else inc(stats.unavailable,r.state==='preview'?plan.notes.join(','):r.state);
    if(r.state!=='preview')assert.equal(plan.text,'');
    if(r.state==='unsupported')inc(stats.limitations,[v.app,v.version,...r.diagnostics.filter(x=>x.startsWith('unsupported/'))].join(' '));
  }
}
assert.equal(stats.examples,info.ai.examples);
assert.equal(stats.versions,info.v1);
assert.equal(root,realpathSync(name));
console.log(JSON.stringify(stats));
