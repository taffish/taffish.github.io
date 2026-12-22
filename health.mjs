// Optional read-only check run *outside* the workflow, from the shipped source.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {probe} from './pages.mjs';

const repository='taffish/taffish.github.io';
const api='https://api.github.com/repos/'+repository+'/actions/workflows/hub-pages.yml';
const hour=3600000;
export async function health({now=Date.now(),read=fetch,latest,fingerprint}={}){
  const get=async suffix=>{
    const headers={'User-Agent':'TAFFISH-Hub-Health'};
    if(read===fetch&&process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
    const response=await read(api+suffix,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
    assert.equal(response.status,200,'Cannot verify workflow: HTTP '+response.status);
    return response.json();
  };
  const workflow=await get('');
  assert.equal(workflow.state,'active','Review workflow state: '+workflow.state);
  const {workflow_runs}=await get('/runs?branch=main&event=schedule&status=completed&per_page=1');
  const run=workflow_runs?.[0];
  assert(run?.event==='schedule'&&run.head_branch==='main'&&run.status==='completed','No completed main schedule');
  assert.equal(run.conclusion,'success','Review last scheduled run: '+run.html_url);
  const age=now-Date.parse(run.created_at);
  assert(age>=0&&age<=4*hour,'Last scheduled check is stale: '+run.created_at);
  let note;
  const {refresh}=await probe({ENABLED:'true',GITHUB_EVENT_NAME:'schedule',GITHUB_REF:'refs/heads/main',GITHUB_REPOSITORY:repository},
    {read,latest,fingerprint,note:message=>{note=message}});
  assert(!refresh,'Review public receipt: '+note);
  return {lastCompleted:run.html_url,scheduledAt:run.created_at,receipt:note};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  console.log(await health());
