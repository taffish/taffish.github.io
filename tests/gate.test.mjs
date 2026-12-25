import assert from 'node:assert/strict';
import test from 'node:test';
import {recipe,contentDigest} from '../common.mjs';
import {probeIndex} from '../ingest/index.mjs';
import {mock} from './fixtures.mjs';
import {health} from '../health.mjs';
import {enabled,probe} from '../pages.mjs';
import {retainedPaths} from '../portal/retained.mjs';

const env={ENABLED:'true',GITHUB_REPOSITORY:'taffish/taffish.github.io',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'schedule'};
test('only deliberately enabled publication; dispatch defaults to verification, PR and forks are checks only',async()=>{
  assert.equal(enabled(env),true);
  const manual={...env,GITHUB_EVENT_NAME:'workflow_dispatch'};
  for(const change of [{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_REPOSITORY:'other/pages'},{GITHUB_REF:'refs/heads/side'},
      {ENABLED:'false'},{ENABLED:undefined},manual,{...manual,VERIFY_ONLY:'true'}]){
    const checked={...env,...change};
    assert.deepEqual(await probe(checked,{read:()=>assert.fail(),latest:()=>assert.fail()}),
      {allow:false,refresh:checked.GITHUB_EVENT_NAME!=='schedule'});
  }
  assert.deepEqual(await probe({...manual,VERIFY_ONLY:'false'}),{allow:true,refresh:true});
});
const notice={...env,GITHUB_EVENT_NAME:'workflow_dispatch',INDEX_REFRESH:'true',VERIFY_ONLY:'false',COLD_CACHE:'false'};
test('Index notifications respect deployment gates and never skip explicit validation or cold checks',async()=>{
  const noProbe={read:()=>assert.fail(),latest:()=>assert.fail()};
  for(const change of [{ENABLED:'false'},{GITHUB_REPOSITORY:'other/pages'},{GITHUB_REF:'refs/heads/side'}]){
    assert.deepEqual(await probe({...notice,...change},noProbe),{allow:false,refresh:false});
  }
  for(const change of [{VERIFY_ONLY:'true'},{VERIFY_ONLY:undefined},{GITHUB_EVENT_NAME:'pull_request'}]){
    assert.deepEqual(await probe({...notice,...change},noProbe),{allow:false,refresh:true});
  }
  for(const change of [{COLD_CACHE:'true'},{INDEX_REFRESH:'false'},{GITHUB_EVENT_NAME:'push'}]){
    assert.deepEqual(await probe({...notice,...change},noProbe),{allow:true,refresh:true});
  }
});
test('automatic checks require the actual upstream HEAD, valid coverage and a matching public build to skip',async()=>{
  const index='1'.repeat(40),r={index_commit:index,generator:recipe(),schema:'hub-forge/1',preview:false,localOnly:false,
    coverage:{bindings_verified:true},retained:retainedPaths.size,generation:index,interface_source:{schema_version:2,commit:index},
    index_sha256:'d'.repeat(64),index_content_sha256:'c'.repeat(64),input_sha256:'b'.repeat(64),payload_sha256:'a'.repeat(64)};
  for(const trigger of [env,notice]){
    const plan=(x,status=200)=>probe(trigger,{latest:async()=>index,read:async()=>Response.json({...r,...x},{status})});
    assert.deepEqual(await plan({}),{allow:true,refresh:false});
    for(const delta of [{coverage:{}},{localOnly:true},{index_commit:'other'},{generator:'changed'},{preview:true},{retained:0},
        {index_content_sha256:null},{index_sha256:''},{input_sha256:undefined},{generation:'unknown'}]){
      assert.deepEqual(await plan(delta),{allow:true,refresh:true});
    }
    assert.equal((await plan({},404)).refresh,true);
    await assert.rejects(plan({},500));
  }
});
test('skip only the top-level clock, verify a new ref and leave a moving target retryable',async()=>{
  const prev='1'.repeat(40),ref='2'.repeat(40),data=await mock([['fixture','1-r1','catalog']],prev).run();
  const r={index_commit:prev,generator:recipe(),schema:'hub-forge/1',preview:false,localOnly:false,
    coverage:{bindings_verified:true},retained:retainedPaths.size,generation:prev,interface_source:{schema_version:2,commit:prev},
    index_sha256:'a'.repeat(64),index_content_sha256:contentDigest(data.index),input_sha256:'b'.repeat(64),payload_sha256:'c'.repeat(64)};
  const check=(index,again=ref,trigger=env)=>{
    let n=0;
    return probe(trigger,{latest:async()=>n++?again:ref,read:async()=>Response.json(r),
      fingerprint:commit=>probeIndex(commit,{fetcher:async url=>{
        assert(url.endsWith('/'+ref+'/index/index.json'));return Response.json(index);
      }})});
  };
  const newer={...data.index,generated_at:'2035-01-01T00:00:00Z'};
  assert(!(await check(newer)).refresh);
  assert(!(await check(newer,ref,notice)).refresh);
  assert((await check(newer,prev)).refresh);
  assert((await check({...newer,interface_source:{...newer.interface_source,commit:ref}})).refresh);
  const revised=structuredClone(newer);
  revised.packages.fixture.generated_at='2035-01-02';
  assert((await check(revised)).refresh);
  assert((await check(revised,ref,notice)).refresh);
  await assert.rejects(check({packages:null}));
});
test('independent health check distinguishes missing or inactive schedules and stale Pages',async()=>{
  const index='f'.repeat(40),now=Date.now(),created_at=new Date(now-60000).toISOString();
  const published={schema:'hub-forge/1',preview:false,localOnly:false,index_commit:index,generator:recipe(),
    index_sha256:'1'.repeat(64),index_content_sha256:'2'.repeat(64),input_sha256:'3'.repeat(64),payload_sha256:'4'.repeat(64),
    coverage:{bindings_verified:true},retained:retainedPaths.size,generation:index,interface_source:{schema_version:2,commit:index}};
  const run={event:'schedule',head_branch:'main',status:'completed',conclusion:'success',created_at,html_url:'https://example.com/run'};
  const check=({state='active',runs=[run],publishedBody=published}={})=>health({now,latest:async()=>index,
    fingerprint:async()=>assert.fail(),read:async(url,opts)=>{
      assert.equal(opts.redirect,'error');
      assert.equal(opts.headers?.Authorization,undefined);
      if(url.includes('hub-pages.yml/runs?'))return Response.json({workflow_runs:runs});
      if(url.endsWith('hub-pages.yml'))return Response.json({state});
      assert(url.startsWith('https://taffish.github.io/build-receipt.json?'));
      return Response.json(publishedBody);
    }});
  assert.equal((await check()).scheduledAt,created_at);
  await assert.rejects(check({state:'disabled_inactivity'}),/disabled_inactivity/);
  await assert.rejects(check({runs:[]}),/No completed/);
  await assert.rejects(check({runs:[{...run,conclusion:'failure'}]}),/last scheduled/);
  await assert.rejects(check({runs:[{...run,created_at:'2001-01-01'}]}),/stale/);
  await assert.rejects(check({publishedBody:{...published,preview:true}}),/Review public/);
});
