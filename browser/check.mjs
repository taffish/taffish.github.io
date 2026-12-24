import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {prepare,receipt,served} from './browser-kit.mjs';
prepare();
const source=receipt();
assert.equal(source,await served());
for(const script of ['compatibility','ai-reading','release','guide','directory','flow-reports','search-ranking','relevance','intent-compare','destinations']){
  execFileSync(process.execPath,[script+'.mjs'],{stdio:'inherit'});
  assert.equal(receipt(),source);assert.equal(await served(),source);
}
console.log('All browser checks passed for '+source);
