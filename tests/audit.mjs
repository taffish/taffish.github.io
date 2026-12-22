import fs from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {root,recipe,sha} from '../common.mjs';
import {readJSON} from '../pipeline.mjs';
import {verify} from '../verify.mjs';
const out=join(root,'evidence');
fs.mkdirSync(out,{recursive:true});
for(const name of process.argv.slice(2)){
  assert(['dist-approved'].includes(name));
  const site=fs.realpathSync(join(root,name)),build=join(site,'build-receipt.json');
  const snapshot=sha(fs.readFileSync(build)),receipt=readJSON(build);
  const state=readJSON(join(site,'../state.json'));
  assert.equal(state.generator,recipe());
  const check=verify(site,state);
  const render=JSON.parse(execFileSync(process.execPath,['tests/render.mjs',site],{cwd:root,encoding:'utf8'}));
  assert.equal(sha(fs.readFileSync(build)),snapshot);
  assert.equal(fs.realpathSync(join(root,name)),site);
  console.log(name,snapshot,render);
  fs.writeFileSync(join(out,name+'-'+Date.now()+'.json'),JSON.stringify({name,snapshot,receipt,check,render},null,2)+'\n',{flag:'wx'});
}
