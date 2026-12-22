import assert from 'node:assert/strict';
import test from 'node:test';
import rank from '../static/assets/search-rank.js';
import {intent,project,taskHints} from '../../runtime/live/task-index.mjs';

const group=rank.field('fictional arrange','');
function matches(query,title,kind='analysis',flag='-Q'){
  const p={id:'#arrange'},s={label:title,kind};
  const facts=project(p,s,taskHints(p,s));
  const {task,match}=rank.scoped(query,intent);
  const value=match(group,rank.field(title,'',flag),facts);
  // The same task filtered through a global posting must give the same
  // answer. Flags belong to the per-row literal index.
  if(task&&!query.includes('-Q')&&!query.includes('-q')){
    const rows=facts.filter(([key])=>key===task.key).map(([, ...rest])=>[1,[0],...rest]);
    const hits=intent.rank(task,rows,{v:[['fictional','7-r1','',true]]});
    assert.equal(hits.ids.includes(1),value>=0,query+' / '+title);
  }
  return value>=0;
}
test('one bilingual scoring rule preserves ordering qualifiers on a new release',()=>{
  for(const q of ['BAM 按坐标排序','按坐标排序','Sort BAM by coordinate','按位置排序']){
    assert(matches(q,'Sort BAM by coordinate'),q);
    for(const label of ['Sort BAM by name','Sort BAM','Index a coordinate-sorted BAM'])assert(!matches(q,label),q);
  }
  assert(matches('按名称排序','Sort by name'));
  assert(!matches('按名称排序','Sort by coordinate'));
  assert(!matches('BAM 排序','Sort VCF by coordinate'));
  assert(matches('BAM 排序 -Q','Sort BAM'));
  assert(!matches('BAM 排序 -q','Sort BAM'));
  assert(!matches('BAM 按未知字段排序','Sort BAM by name'));
});

test('literal CLI flags, directional conversions, object queries and reference queries stay distinct',()=>{
  assert(matches('VCF 排序','Sort VCF files'));
  assert(matches('FASTQ 转 FASTA','Convert FASTQ to FASTA'));
  assert(!matches('FASTQ 转 FASTA','Convert FASTA to FASTQ'));
  assert(matches('查询','Read one object','query'));
  assert(!matches('查询','Open help','query'));
  assert(matches('帮助','Open help','query'));
  assert(!matches('版本','Read one object','query'));
  assert(matches('版本','Check version','query'));
  assert(matches('arrange -Q','Inspect file'));
  assert(!matches('arrange -q','Inspect file'));
});

test('report evidence belongs only to the selected use',()=>{
  const p={id:'#input',label:'Check sorted, indexed files','taffish:form':{
    results:[{key:'q',doc:'Open the sample_qc_report.html file.'}]}};
  const tags=results=>{
    const s={label:'Read samples',kind:'analysis',results};
    return project(p,s,taskHints(p,s)).map(f=>f[0]);
  };
  assert(!tags([]).includes('qc'));
  assert(tags(['q']).includes('qc'));
});
