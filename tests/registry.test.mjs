import test from 'node:test';
import assert from 'node:assert/strict';
import {addInstallation} from '../registry.mjs';

const run=(deps={},parents={},latest='1-r1')=>{
  const make=(app,version,d={})=>({app,version,command:'taf-'+app,dependencies:Object.keys(d),
    kind:app==='flow'?'flow':'tool',url:app+'/'+version,raw:{dependencies:d}});
  const flow=make('flow','3-r1',deps);
  const versions=[make('unit','1-r1'),make('unit','2-r1'),make('parent','1-r1',parents),flow];
  addInstallation(new Map(versions.map(v=>[v.app,{}])),versions,
    {packages:{unit:{latest}},commands:{'taf-unit':{package:'unit',version:latest}}});
  return flow;
};
test('transitive dependency pins before the Flow, exact defaults and deduplication',()=>{
  const r=run({parent:'1-r1','taf-unit':'latest'},{unit:'*'});
  assert.deepEqual(r.installChain,['taf install unit 1-r1','taf install parent 1-r1','taf install flow 3-r1']);
  assert.equal(r.dep['taf-unit'].url,'unit/1-r1');
  assert.equal(run({'taf-unit':'2-r1'}).installChain[0],'taf install unit 2-r1');
});
test('no inferred default, no incomplete install list on cycles or unresolvable pins',()=>{
  assert.equal(run({unit:null},{},null).installChain,null);
  assert.equal(run({other:'3-r1'}).installChain,null);
  assert.equal(run({parent:'1-r1'},{flow:'3-r1'}).installChain,null);
});
