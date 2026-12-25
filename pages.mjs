// The cache is a performance hint, not evidence that Pages published a build.
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import assert from 'node:assert/strict';
import {root,recipe} from './common.mjs';
import {retainedPaths} from './portal/retained.mjs';
import {verify} from './verify.mjs';
import {head,probeIndex} from './ingest/index.mjs';
import {readJSON} from './pipeline.mjs';

// Only an explicit release request can deploy from workflow_dispatch.
export function enabled(env){
  return env.ENABLED==='true'&&env.GITHUB_REPOSITORY==='taffish/taffish.github.io'&&
    env.GITHUB_REF==='refs/heads/main'&&(['push','schedule'].includes(env.GITHUB_EVENT_NAME)||
    env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.VERIFY_ONLY==='false');
}
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export function published(r){
  return r?.schema==='hub-forge/1'&&r.localOnly===false&&r.preview===false&&
    r.generator===recipe()&&/^[0-9a-f]{40}$/.test(r.index_commit)&&r.coverage?.bindings_verified===true&&
    r.retained===retainedPaths.size&&r.interface_source?.schema_version===2&&
    r.generation===r.interface_source.commit&&/^[0-9a-f]{40}$/.test(r.generation)&&
    [r.index_sha256,r.index_content_sha256,r.input_sha256,r.payload_sha256].every(digest);
}
export async function probe(env,{latest=head,read=fetch,fingerprint=probeIndex,note=()=>{}}={}){
  const allow=enabled(env);
  const outcome=(refresh,reason)=>{note(reason);return {refresh,allow}};
  const indexRefresh=env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.INDEX_REFRESH==='true'&&
    env.VERIFY_ONLY==='false'&&env.COLD_CACHE!=='true';
  if(env.GITHUB_EVENT_NAME!=='schedule'&&!indexRefresh)return outcome(true,allow?'release check':'validation only');
  if(!allow)return outcome(false,indexRefresh?'Index refresh disabled':'scheduled deployment disabled');
  const index=await latest();
  assert.match(index,/^[0-9a-f]{40}$/);
  const response=await read('https://taffish.github.io/build-receipt.json?index='+index,
    {cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(response.status===404)return outcome(true,'no published receipt');
  assert.equal(response.status,200,'Cannot confirm deployed build');
  const r=await response.json();
  if(!published(r))return outcome(true,'verify generator and published receipt');
  if(r.index_commit===index)return outcome(false,'current Index '+index);
  if(await fingerprint(index)!==r.index_content_sha256)return outcome(true,'changed Index '+index);
  if(await latest()!==index)return outcome(true,'Index advanced during probe');
  return outcome(false,'equivalent Index '+index+'; retained snapshot '+r.index_commit);
}

export async function decide({site,seen,latest,read}){
  const state=readJSON(join(site,'../state.json'));
  assert.equal(state.mode,'github','Local builds cannot be published');
  assert.equal(state.generator,recipe(),'Generator changed');
  const check=verify(site,state);
  const receipt=readJSON(join(site,'build-receipt.json'));
  assert(!receipt.preview&&!receipt.localOnly);
  const result=await read('https://taffish.github.io/build-receipt.json?expected='+receipt.payload_sha256,
    {cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  let deploy=true;
  if(result.status===200){
    const remote=await result.json();
    deploy=!isDeepStrictEqual(remote,receipt);
  }else assert.equal(result.status,404,'Unable to verify currently published receipt');
  assert.match(seen,/^[0-9a-f]{40}$/);
  assert.equal(seen,await latest(),'Index changed during validation');
  return {deploy,check};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  assert(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_OUTPUT);
  if(process.argv[2]==='--probe'){
    const flags=await probe(process.env,{note:reason=>{
      console.log(reason);
      if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'Hub: '+reason+'\n');
    }});
    for(const [key,value] of Object.entries(flags))fs.appendFileSync(process.env.GITHUB_OUTPUT,key+'='+value+'\n');
    console.log(flags);
    process.exit(0);
  }
  assert(!process.argv[2]);
  const site=join(root,'.work/github/current/site');
  const {deploy,check}=await decide({site,seen:process.env.INDEX_HEAD,latest:()=>head(),read:fetch});
  console.log({deploy,check});
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'deploy='+deploy+'\n');
}
