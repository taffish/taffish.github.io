import assert from 'node:assert/strict';
import {sha} from '../common.mjs';

function count(text){
  const [header,...rows]=text.replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n');
  if(header!=='item\tvalue'||rows.some(r=>!/^[^\t\r\n"]+\t[^\t\r\n"]+$/.test(r)))return null;
  const counts=new Map();
  for(const r of rows)counts.set(r,(counts.get(r)??0)+1);
  return counts;
}
export function observe(kind,a,b){
  if(kind==='identity'){
    const keys=['software','release','interface','input'];
    const valid=(k,v)=>typeof v==='string'&&(['interface','input'].includes(k)?/^[a-f0-9]{64}$/.test(v):!!v.trim());
    const missing=keys.filter(k=>!valid(k,a?.[k])||!valid(k,b?.[k]));
    const changed=keys.filter(k=>!missing.includes(k)&&a[k]!==b[k]);
    return {verdict:changed.length?'different':missing.length?'unknown':'match',missing,changed};
  }
  if(typeof a!=='string'||typeof b!=='string')return {verdict:'unknown',reason:'missing'};
  if(kind==='bytes'){
    const file=s=>({bytes:Buffer.byteLength(s),sha256:sha(s)});
    return {verdict:Buffer.from(a).equals(Buffer.from(b))?'match':'different',reference:file(a),observed:file(b)};
  }
  assert.equal(kind,'rows');
  const left=count(a),right=count(b);
  if(!left||!right)return {verdict:'unknown',reason:'schema'};
  const rows=[...new Set([...left.keys(),...right.keys()])].sort().map(key=>
    ({row:key,reference:left.get(key)??0,observed:right.get(key)??0}));
  return {verdict:rows.every(r=>r.reference===r.observed)?'match':'different',rows};
}

export function replay(methods){
  const seen=new Set(),bilingual=v=>['zh','en'].every(k=>typeof v?.[k]==='string'&&v[k].trim());
  return methods.filter(m=>m.review?.type!=='draft').map(m=>{
    const {review,source,id}=m;
    assert(['identity','bytes','rows'].includes(id)&&!seen.has(id),'Unsupported or duplicate comparison');
    seen.add(id);
    assert(review?.type==='engineering'&&review.reviewer?.trim()&&Number.isSafeInteger(review.revision)&&review.revision>0);
    assert.match(review.date,/^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(review.date).toISOString().slice(0,10),review.date);
    assert(source.title.trim()&&new URL(source.url).protocol==='https:'&&!/[\s<>]/.test(source.url));
    assert([m.title,m.summary,m.use,m.rule,m.limit,source.scope].every(bilingual),'Need bilingual scope and limits');
    const labels=new Set();
    const trials=m.cases.map(([key,label,sample,expected])=>{
      assert(/^[a-z][a-z-]*$/.test(key)&&!labels.has(key)&&bilingual(label));
      labels.add(key);
      const result=observe(id,m.reference,sample);
      assert.equal(result.verdict,expected,id+'/'+key+' did not reproduce');
      return {key,label,sample,expected,result};
    });
    for(const outcome of ['match','different'])assert(trials.some(t=>t.expected===outcome),'Missing '+outcome);
    return {schema:'hub-method-evidence/1',kind:'synthetic',id,review,source,reference:m.reference,trials};
  });
}
