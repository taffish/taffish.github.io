import assert from 'node:assert/strict';

// The denominator is all indexed versions, not just default versions.
// Explicit null is normal. Incomplete discovery is a separate state.
export function coverage(items){
  const result={total:items.length,released_v1:0,package:0,catalog:0,missing:0,unknown:0,conflict:0};
  for(const v of items){
    assert(['package','catalog','missing','unknown','conflict'].includes(v.status));
    result[v.status]++;
    if(['package','catalog'].includes(v.status)){
      assert(v.interface&&v.lookup&&v.profile==='help-v1'&&Number.isSafeInteger(v.revision)&&v.revision>0);
      assert.match(v.sha256,/^[a-f0-9]{64}$/);
      result.released_v1++;
    }else assert(!v.interface&&!v.lookup&&!v.profile&&!v.revision&&!v.sha256,'Unbound edition advertised as bound');
  }
  return {...result,bindings_verified:!!items.length&&!result.unknown&&!result.conflict,
    all_released_v1:!!items.length&&result.released_v1===items.length};
}
