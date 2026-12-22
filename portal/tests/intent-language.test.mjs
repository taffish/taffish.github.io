import assert from 'node:assert/strict';
import test from 'node:test';
import {intent,project,overview} from '../../runtime/live/task-index.mjs';
import {taskHints} from '../search.mjs';

test('held-out bilingual variants; whole tokens and meaningful constraints',()=>{
  for(const raw of ['请问　怎么统计ＦＡＳＴＱ文件？','如何统计 FASTQ 文件中的 reads 数量？','Number of sequences in FASTQ files','我想知道FASTQ里有多少条序列？']){
    const q=intent.parse(raw);
    assert.equal(q.key,'stats');
    assert.deepEqual(q.types,['fastq']);
  }
  for(const raw of ['FASTQ','-R','--threads','taf-submarine-v1.2-r3','convertor','somebody stats',
    'FASTQ统计 --rare','统计带有未知限定的 FASTQ','sort BAM by tag','FASTQ统计并删除序列','合并后去重','FASTQ 长度和数量统计']){
    assert.equal(intent.parse(raw),null,raw);
  }
  for(const raw of ['FASTQ->FASTA','如何将 FASTQ 转换成 FASTA？','How do I convert FASTQ to FASTA?']){
    const q=intent.parse(raw);
    assert.deepEqual(q.types,['fastq','fasta']);
    assert.equal(intent.describe(q,false),'convert · FASTQ → FASTA');
  }
  assert.equal(intent.parse('FASTQ 质量 控制').key,'qc');
  assert.equal(intent.parse('quality assessment for fastq').key,'qc');
  assert.equal(intent.parse('sequence length distribution').metric,'length');
});

const projectUse=(label,doc='',kind='analysis')=>{
  const p={id:'#series'},s={kind,label,doc};
  return project(p,s,taskHints(p,s));
};
test('co-occurrence and prior state are not actions; report and input hints stay distinct',()=>{
  for(const title of ['Read already sorted BAM','Merge coordinate-sorted BAM','Index sorted BAM','Inspect input without sorting'])
    assert(!projectUse(title).some(([k])=>k==='sort'));
  assert(!projectUse('Compare BAM to SAM').some(([k])=>k==='convert'));
  assert(!projectUse('Concatenate sequences sharing an ID across files').some(([k])=>k==='merge'));
  assert(!projectUse('Assemble transcripts from RNA-seq reads').some(([k])=>k==='assembly'));
  assert(!overview({summary:'RNA-seq de novo transcriptome assembly'}).some(([k])=>k==='assembly'));
  assert(projectUse('Genome assembly').some(([k])=>k==='assembly'));
  assert.deepEqual(projectUse('Show FASTQ statistics','','query').map(row=>row[0]),['lookup']);
  const item=projectUse('Concatenate matching FASTA files','Supply one directory.')[0];
  assert(item.at(-1).includes('directory'));
});
test('metadata is not a usage and cannot imply verified format direction',()=>{
  const meta={v:[['demo','1-r1','',true]]};
  const rows=overview({summary:'A single-cell atlas'}).filter(([k])=>k==='singlecell').map(([, ...rest])=>[0,[0],...rest]);
  const query=q=>intent.rank(intent.parse(q),rows,meta);
  assert.equal(query('单细胞').apps.get('demo').source,'metadata');
  assert.equal(query('single cell FASTQ').ids.length,0);
  const {ids}=intent.rank(intent.parse('FASTA to FASTQ'),[[1,[0],100,['fasta','fastq'],'','',[]]],meta);
  assert.equal(ids.length,0);
});
