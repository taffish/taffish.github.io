import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join,relative,dirname} from 'node:path';
import fs from 'node:fs';

export const root=fileURLToPath(new URL('.',import.meta.url));
export const sha=x=>createHash('sha256').update(x).digest('hex');
// The only volatile field is the top-level Index generation time. Keep all
// release metadata, pins, trust records, counts and the catalog pointer.
export function contentDigest({generated_at,...index}){
  return sha(JSON.stringify(index));
}
export const key=v=>v.app+'/'+v.version;
export const safe=s=>{
  assert(typeof s==='string'&&/^[a-zA-Z0-9_][a-zA-Z0-9_+.-]*$/.test(s),'Invalid path segment');
  return s;
};
export function files(root){
  const list=[];
  for(const f of fs.readdirSync(root,{recursive:true,withFileTypes:true})){
    if(f.isDirectory())continue;
    const p=relative(root,join(f.parentPath,f.name));
    assert(f.isFile(),'Not a regular file: '+p);
    list.push(p);
  }
  return list.sort();
}
export const relPath=p=>{
  assert(typeof p==='string'&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&!/[\\\x00-\x1f]/.test(s)),'Unsafe relative path '+p);
  return p;
};
export function writer(site){
  const made=new Set();
  return (path,data)=>{
    const pathOnDisk=join(site,relPath(path)),k=path.toLowerCase();
    assert(!made.has(k),'Duplicate or case-ambiguous path '+path);
    made.add(k);
    fs.mkdirSync(dirname(pathOnDisk),{recursive:true});
    fs.writeFileSync(pathOnDisk,data,{flag:'wx'});
  };
}
export function recipe(){
  const sources=['build.mjs','compose.mjs','common.mjs','inventory.mjs','pipeline.mjs','verify.mjs','registry.mjs','LICENSE','CONTENT-LICENSE'];
  for(const sub of ['ingest','runtime','shells','maps','ai','portal'])
    for(const name of files(join(root,sub)))if(!/^(?:tests?[./-]|evidence\/|README\.md)/.test(name))sources.push(sub+'/'+name);
  return sha(JSON.stringify(sources.map(n=>[n,sha(fs.readFileSync(join(root,n)))])));
}
