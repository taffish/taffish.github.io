import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve,join,dirname,relative} from 'node:path';
import {root,sha,recipe,contentDigest} from './common.mjs';
import {inventory} from './inventory.mjs';
import {compose} from './compose.mjs';
import {verify} from './verify.mjs';

export const readJSON=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function from(run){
  const raw=fs.readFileSync(join(run,'state.json'));
  assert.equal(sha(raw),fs.readFileSync(join(run,'state.sha256'),'utf8').trim(),'Cache index damaged');
  return {site:join(run,'site'),state:JSON.parse(raw)};
}
const save=(file,x)=>fs.writeFileSync(file,JSON.stringify(x)+'\n',{flag:'wx'});
function identity(data,generator,mode){
  return sha(JSON.stringify([mode,generator,contentDigest(data.index),data.catalog,!!data.retained,...Array.from(data.entries,([id,x])=>
    [id,x.sha256,x.origin,x.reviewSha256,x.revision])]));
}
function current(link,base){
  let stat;
  try{stat=fs.lstatSync(link)}catch(e){if(e.code==='ENOENT')return null;throw e}
  assert(stat.isSymbolicLink(),'Refuse to replace a regular file');
  const site=resolve(dirname(link),fs.readlinkSync(link));
  assert(dirname(dirname(site))===base&&site.endsWith('/site'),'Unexpected local pointer');
  return dirname(site);
}
export async function publishLocal(data,{mode,workspace=root,confirm=async()=>data.indexCommit}){
  assert(['github','approved'].includes(mode)&&!data.preview);
  assert(!data.failures.length&&!data.handoffs.length);
  const remote=mode==='github',base=join(workspace,'.work',mode);
  fs.mkdirSync(base,{recursive:true});
  if(remote)assert([...data.packageStates.values()].every(s=>!['unknown','conflict'].includes(s.state)),'Unresolved Index bindings');
  const link=join(workspace,'dist-approved');
  // The ephemeral runner persists only this last complete tree, never a symlink.
  const cached=join(base,'current');
  const old=remote?(fs.existsSync(cached)?cached:null):current(link,base);
  const generator=recipe(),input=identity(data,generator,mode);
  const guard=async()=>{
    assert.equal(await confirm(),data.indexCommit,'Stale Index: discard staging');
    assert.equal(recipe(),generator,'Build sources changed');
    if(!remote)assert.equal(current(link,base),old,'Newer build already visible');
  };
  let last=null,check;
  if(old){
    try{
      const candidate=from(old);
      assert.equal(candidate.state.mode,mode);
      if(candidate.state.generator===generator){
        // Verify the whole prior site only when it becomes the output. For a delta
        // validate reused files individually, then audit the entire new tree once.
        if(candidate.state.input===input)check=verify(candidate.site,candidate.state,data);
        last=candidate;
      }
    }catch(e){console.warn('Ignoring invalid cache:',e.message.slice(0,160))}
  }
  if(last?.state.input===input){
    await guard();
    return {site:last.site,unchanged:true,check,receipt:readJSON(join(last.site,'build-receipt.json')),
      rebuilt:[],reused:Object.keys(last.state.families)};
  }
  const run=fs.mkdtempSync(join(base,'stage-')),site=join(run,'site');
  fs.mkdirSync(site);
  try{
    const tree=await inventory(data,last);
    const {state,receipt,rebuilt,reused}=compose({data,tree,site,previous:last,generator,input,mode});
    check=verify(site,state,data);
    save(join(run,'state.json'),state);
    fs.writeFileSync(join(run,'state.sha256'),sha(fs.readFileSync(join(run,'state.json')))+'\n',{flag:'wx'});
    save(join(run,'audit.json'),{check,rebuilt,reused});
    await guard();
    if(remote){
      if(old)fs.renameSync(old,run+'-prior');
      fs.renameSync(run,cached);
    }else{
      const next=join(run,'pointer');
      fs.symlinkSync(relative(workspace,site),next);
      fs.renameSync(next,link);
    }
    return {site:remote?join(cached,'site'):site,unchanged:false,receipt,check,rebuilt,reused};
  }catch(e){
    save(join(run,'failed.json'),{index:data.indexCommit,error:e.stack.slice(0,2000)});throw e;
  }
}
