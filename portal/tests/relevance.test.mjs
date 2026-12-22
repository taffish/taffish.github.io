import test from 'node:test';
import assert from 'node:assert/strict';
import {project,taskHints,overview,intent} from '../../runtime/live/task-index.mjs';

// Synthetic entries, never shipped. Only the current scenario may answer.
function has(query,s,p={},v={}){
  const process={id:'#anonymous',...p},use={kind:'analysis',...s};
  const q=intent.parse(query);assert(q,query);
  return project(process,use,taskHints(process,use),v).some(f=>intent.score(q,f)>=0);
}
const report={'taffish:form':{results:[
  {key:'bins',doc:'The report contains a read length histogram.'},
  {key:'mean',doc:'Mean length per file.'},
  {key:'other',doc:'Quality score histogram.'}
]}};
test('a threshold count and a shared log are not total counts or a length distribution',()=>{
  const item={label:'Count FASTQ records at length cutoffs',context:{stdin:'unused'}};
  assert(has('统计 FASTQ',item));
  assert(!has('FASTQ 有多少条序列',item));
  assert(!has('序列长度统计',item));
  assert(!has('FASTQ 序列长度分布',{label:'Order FASTQ records by length',results:['log']},
    {'taffish:form':{results:[{key:'log',doc:'For another command, this holds the word distribution.'}]}}));
  assert(has('FASTQ 有多少条序列',{label:'Count FASTQ records'}));
});
test('a new metadata-only release with a directional summary never answers in reverse',()=>{
  const [row]=overview({summary:'Converts FASTQ to FASTA.'}).filter(r=>r[0]==='convert');
  assert(row);
  assert(intent.score(intent.parse('FASTQ 转 FASTA'),row,true)>=0);
  for(const q of ['FASTA 转 FASTQ','FASTA 格式转换'])assert.equal(intent.score(intent.parse(q),row,true),-1);
  assert(!overview({summary:'FASTA-to-TSV statistics.'}).some(r=>r[0]==='convert'));
  assert(has('提取 FASTA 序列',{label:'Extract selected FASTA records'}));
});

test('the selected example and parameter are scoped to one usage',()=>{
  const p={inputs:[{id:'in_file',label:'Input','taffish:inputRole':'input-path'},{id:'column',label:'Metric'}]};
  const s={label:'Generate histogram',inputs:[{input:'in_file'},{input:'column'}],
    examples:[{values:[{ref:{input:'in_file'},value:{resourceHint:'reads.fq.gz'}},{ref:{input:'column'},value:'ReadLen'}]}]};
  assert(has('FASTQ 序列长度分布',s,p));
  for(const input of ['in_file','column'])assert(!has('FASTQ 序列长度分布',{...s,inputs:[{input}]},p));
  assert(!has('FASTQ 序列长度分布',{...s,examples:[]},p));
});
test('action evidence can move from a title to an alias, a result, or another positive sentence',()=>{
  const fields=[{input:'source'}],source={id:'source',label:'Reference FASTA','taffish:inputRole':'input-path'};
  const entry={...report,inputs:[source]};
  for(const p of [{id:'#module_extract_sequences'}, {baseCommand:['taf-fictional','exportSubsequences','extract_sequences.pl']},
    {'taffish:form':{aliases:['get-extract-sequences']}}]){
    assert(has('提取 FASTA 序列',{label:'Write selected features',inputs:fields},{...entry,...p}));
    assert(!has('提取 FASTA 序列',{label:'Write selected features',inputs:[]},{...entry,...p}));
    assert(!has('提取序列',{label:'Show help',kind:'query',inputs:fields},{...entry,...p}));
  }
  const label='Read FASTQ files';
  for(const q of ['FASTQ序列长度分布','FASTQ read length distribution','绘制 FASTQ 读长直方图']){
    assert(has(q,{label,results:['bins']},report));
    for(const results of [[],['mean'],['other']])assert(!has(q,{label,results},report));
    assert(!has(q,{label,doc:'This does not output a read length histogram.'}));
  }
  assert(has('合并 FASTQ 文件',{label,doc:'Supply a directory. Concatenate FASTQ files in order.'}));
  assert(has('merge FASTQ files',{label,examples:[{doc:'Concatenate input files in order.'}]}));
  assert(!has('合并 FASTQ 文件',{label,doc:'Do not concatenate files.'}));
  for(const label of ['Merge paired-end FASTQ files','Merge overlapping reads from FASTQ files','Join FASTQ files by ID'])
    assert(!has('合并 FASTQ 文件',{label}));
});
test('the observed input, output and deduplication key must answer the question',()=>{
  const p={inputs:[{id:'reads',label:'Source VCF','taffish:inputRole':'input-path'},
    {id:'target',label:'FASTQ output','taffish:inputRole':'output-path'}]};
  const s={label:'Convert records',inputs:[{input:'reads'},{input:'target'}]};
  assert(has('VCF 转 FASTQ',s,p));
  assert(!has('FASTQ 格式转换',s,p));
  assert(!has('FASTQ 转 VCF',s,p));
  assert(has('FASTQ 格式转换',{label:'Convert FASTQ to another format'}));
  assert(has('去除重复序列',{label:'Remove duplicate sequences by exact sequence'}));
  for(const label of ['Remove duplicate annotation rows','Remove duplicate sequences by name',
    'Remove duplicate records by sequence ID'])assert(!has('去除重复序列',{label}));
  assert(!has('统计 reads 数量',{label:'Include insert lengths',doc:'Count records from BAM.'},{id:'#stats',label:'Read summary'}));
  assert(!has('序列长度统计',{label:'Calculate annotation statistics',doc:'Use FASTA to supply the sequence length.'}));
  assert(!has('质控',{label:'Export QC parameters to CSV'}));
});

test('secondary results cannot borrow a reference format or a downstream report',()=>{
  assert(!has('统计 FASTA',{label:'Compute annotation statistics',doc:'Supply a reference FASTA to get feature lengths.'}));
  assert(has('统计 FASTA',{label:'Summarize sequence lengths',doc:'Supply a FASTA file.'}));
  const data={label:'Calculate QC metrics',results:['file']};
  const output=doc=>({'taffish:form':{results:[{key:'file',doc}]}});
  assert(!has('质控报告',data,output('Check totals before making a report.')));
  assert(has('质控报告',data,output('Open the HTML report.')));
  const facts=overview({summary:'Per-read summaries from alignments.',keywords:['reads','bam']});
  assert(!facts.some(r=>intent.score(intent.parse('序列统计'),r,true)>=0));
});

test('adjacent leads remain separate from direct uses and do not disappear on ties',()=>{
  const editions=[['c','1-r1','',true],['b','2-r1','',true],['a','1-r1','',true]];
  const v={summary:'Toolkit for manipulating FASTA and FASTQ sequences.',keywords:['fastq','fasta']};
  const task=intent.parse('合并 FASTQ 文件'),facts=overview(v).find(r=>r[0]==='merge');
  assert(facts);
  const rows=editions.map((_,i)=>[i,[i],...facts.slice(1)]);
  const a=intent.rank(task,rows,{v:editions});
  assert.deepEqual(a.ids,[0,1,2]);
  assert.equal(a.notes.get(0),'lead:toolkit');
  assert.equal(a.apps.get('b').source,'metadata');
  const direct=[3,[1],150,['fastq'],'','',['file']];
  const b=intent.rank(task,[...rows,direct],{v:editions});
  assert.deepEqual(b.ids,[3,0,2]);
  assert.equal(b.apps.get('b').source,'usage');
  assert.deepEqual([...b.apps.values()].map(x=>x.order),[0,1,2]);
  assert(!has('合并 FASTQ 文件',{label:'Read FASTQ records'}, {},v));
  assert(!has('FASTQ 序列长度分布',{label:'Inspect a FASTQ file'}, {},{...v,keywords:['fastq','plot']}));
});
