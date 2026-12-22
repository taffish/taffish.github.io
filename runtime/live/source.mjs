import {valid} from './routes.mjs';
const fail=m=>{throw Error(m)};
const check=(ok,m)=>ok||fail(m);
const max=32*1024*1024;
const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
export const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export async function bounded(stream,limit){
  const r=stream.getReader(),parts=[];let length=0;
  try{
    for(;;){
      const {done,value}=await r.read();if(done)break;
      length+=value.length;
      if(length>limit){await r.cancel();fail('Size limit exceeded')}
      parts.push(value);
    }
  }finally{r.releaseLock()}
  const out=new Uint8Array(length);let off=0;
  for(const p of parts){out.set(p,off);off+=p.length}return out;
}
export async function httpRead(path,limit){
  const r=await fetch('/'+path,{mode:'same-origin',redirect:'error',cache:'no-cache'});
  if(!r.ok)fail('Cannot read '+path);
  return bounded(r.body,limit);
}
// A GUI may inject an offline byte transport. No DOM, storage or CLI is required.
export function createSource(read=httpRead){
  const cache=new Map();
  function memo(key,fn){
    if(!cache.has(key)){
      const value=Promise.resolve().then(fn).catch(e=>{if(cache.get(key)===value)cache.delete(key);throw e});
      cache.set(key,value);
      if(cache.size>6)cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  const path=v=>valid(v.app)&&valid(v.version)?v.app+'/'+v.version:fail('Invalid key');
  async function getApp(app){
    check(valid(app),'Invalid app');
    return memo('app:'+app,async()=>{
      const rows=JSON.parse(decode(await read('catalog/'+app+'.json',4*1024*1024)));
      check(rows.length&&new Set(rows.map(v=>v.version)).size===rows.length,'Ambiguous catalog');
      for(const v of rows){
        check(v.app===app&&v.url==='apps/'+path(v)+'/index.html'&&!!v.manifest===v.help,'Invalid catalog row');
        if(v.help)check(v.manifest.source_commit===v.raw.source.commit&&v.manifest.profile==='help-v1'&&v.profile===v.manifest.profile&&v.revision===v.manifest.description_revision,'Wrong revision');
      }
      return rows;
    });
  }
  async function getInterface(v){
    const m=v.manifest,id=path(v);
    check(m&&m.bytes>0&&m.bytes<=max&&m.compressed_bytes<=max,'Missing or too large');
    return memo('cwl:'+id+':'+m.interface_sha256+':'+m.file_sha256,async()=>{
      const bytes=await read('data/'+id+'/interface.cwl.gz',m.compressed_bytes);
      check(bytes.length===m.compressed_bytes&&await hash(bytes)===m.file_sha256,'Compressed SHA-256 mismatch');
      const raw=await bounded(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),m.bytes);
      check(raw.length===m.bytes&&await hash(raw)===m.interface_sha256,'CWL SHA-256 mismatch');
      return raw;
    });
  }
  async function getMap(v,lang){
    if(!v.art)return {};
    const name=path(v)+'/'+lang;
    check(['zh','en'].includes(lang),'Bad language');
    return memo('map:'+name,async()=>{
      const b=await read('art/'+name+'.json',2**21);
      check(await hash(b)===v.art[lang],'Flow art mismatch');return JSON.parse(decode(b));
    });
  }
  return {getApp,getInterface,getMap};
}
