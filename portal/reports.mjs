import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {retainedPaths} from './retained.mjs';
import {publicSite} from './geo.mjs';

// Only vetted public HTML. Never derive ownership from a dependency, a
// directory name, an interface example, or the current default release.
export function reportIndex(groups){
  const byRelease=new Map(),paths=new Set();
  for(const {targets,files} of groups){
    assert(targets.length&&files.some(f=>f.kind==='main'),'Missing report owner or main report');
    for(const {path,bytes,kind,zh,en} of files){
      assert(typeof path==='string'&&/^(?:[\w-]+\/)+[\w.-]+\.html$/.test(path)&&
        (path.startsWith('flows/')&&retainedPaths.has(path)||path.startsWith('rnaseq-flows/examples/')),
        'Unreviewed report path: '+path);
      assert(!paths.has(path),'Duplicate report path');paths.add(path);
      assert(Number.isSafeInteger(bytes)&&bytes>0&&['main','supplement'].includes(kind));
      assert([zh,en].every(x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=100&&!/[\x00-\x1f]/.test(x)),'Bad report label');
    }
    for(const {app,version,commit,role} of targets){
      const key=app+'/'+version;
      assert(/^[\w.+-]+$/.test(app)&&/^[\w.+-]+-r[1-9]\d*$/.test(version)&&/^[a-f0-9]{40}$/.test(commit));
      assert(!byRelease.has(key)&&['workflow','compiler'].includes(role),'Ambiguous report owner: '+key);
      byRelease.set(key,{commit,files:files.map(({path,bytes,kind,zh,en})=>({
        url:publicSite+'/'+path,kind,role,bytes,zh,en
      }))});
    }
  }
  return v=>{
    const key=v.app+'/'+v.version,entry=byRelease.get(key);
    if(!entry)return;
    assert(v.kind==='flow'&&v.repository==='https://github.com/taffish/'+v.app&&
      v.raw.source.commit===entry.commit,'Flow report identity mismatch: '+key);
    return entry.files;
  };
}
export const reportsFor=reportIndex(JSON.parse(readFileSync(new URL('./flow-reports.json',import.meta.url))));
export const aiReports=reports=>reports?.map(({en,zh,...r})=>({...r,title:en}));
