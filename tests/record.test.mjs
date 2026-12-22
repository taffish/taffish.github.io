import assert from 'node:assert/strict';
import test from 'node:test';
import {worksheet} from '../ai/record.mjs';
test('Snapshot and public evidence are separate from unfilled project evidence',()=>{
  const build={input_sha256:'f'.repeat(64),localOnly:true};
  const r={v:{app:'demo',repository:'demo',version:'1-r1',raw:{container:{
    image:'repo:tag',digest:'root',platform_digests:{amd64:'leaf'}}}},item:{status:'missing'}};
  const w=worksheet(r,build);
  assert.equal(w.reference.image.by_platform.amd64,'leaf');
  assert.equal(w.reference.description.sha256,null);
  assert.equal(w.local_only.image_digest,null);
  assert.equal(w.local_only.conclusion,null);
  assert.equal(w.state,'blank');
  assert.equal(w.build.input_sha256,build.input_sha256);
  assert.notDeepEqual(w,worksheet(r,{...build,input_sha256:'a'.repeat(64)}));
});
