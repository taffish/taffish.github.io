// Check only the first-launch data prerequisite, not publication authority.
import {readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {coverage} from '../ai/coverage.mjs';
import {verify} from '../verify.mjs';
const [name,gate,...rest]=process.argv.slice(2);
assert(['dist-approved','.work/github/current/site'].includes(name)&&!rest.length&&
  (!gate||gate==='--require-bound'||gate==='--list'));
const site=realpathSync(name),read=p=>JSON.parse(readFileSync(join(site,p)));
const r=read('build-receipt.json');
verify(site,read('../state.json'));
const entries=read('ai/index.json').apps.flatMap(a=>read('ai/'+a.index).versions.map(v=>({...v,app:a.app})));
const result=coverage(entries);
assert.deepEqual(r.coverage,result);
assert.equal(result.total,r.versions);
assert.equal(result.missing+result.unknown+result.conflict,r.versions-r.help);
assert.equal(realpathSync(name),site);
console.log(JSON.stringify({snapshot:r.payload_sha256,preview:r.preview,localOnly:r.localOnly,...result,
  ...(gate==='--list'?{remaining:entries.filter(v=>v.profile!=='help-v1')
    .map(({app,version,source_commit,status,profile})=>({app,version,source_commit,status,profile}))}:{})}));
assert.equal(r.help,result.released_v1);
assert.equal(r.bundled,result.package);
if(gate==='--require-bound'&&(r.preview||!result.bindings_verified)){
  console.error('Index contains unverified bindings. Keep the current site.');
  process.exitCode=1;
}
