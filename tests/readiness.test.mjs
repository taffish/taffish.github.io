import test from 'node:test';
import assert from 'node:assert/strict';
import {coverage} from '../ai/coverage.mjs';
test('Completeness of ingestion differs from coverage of the catalog',()=>{
  const full={interface:'i',sha256:'a'.repeat(64),status:'catalog',profile:'help-v1',revision:1,lookup:'l'};
  const input=[full,{...full,status:'package'}];
  assert(!coverage([]).bindings_verified);
  assert(coverage(input).all_released_v1);
  const reports=coverage([...input,{status:'missing'}]);
  assert(reports.bindings_verified&&!reports.all_released_v1);
  assert.equal(reports.released_v1,2);
  for(const status of ['unknown','conflict'])assert(!coverage([...input,{status}]).bindings_verified);
  for(const delta of [{status:'unknown'},{interface:null},{revision:null},{sha256:''},{lookup:null},
    {status:'local-candidate'},{profile:'help-v1-draft5'}])assert.throws(()=>coverage([{...full,...delta}]));
});
