import assert from 'node:assert/strict';
import test from 'node:test';
import {nav} from '../ai/nav.mjs';
import {CAP,size} from '../ai/text.mjs';
import {taskHints} from '../portal/search.mjs';

const p={
  id:'#inspect',baseCommand:['taf-demo','utility','inspect'],
  inputs:[{id:'reads',label:'FASTQ reads'},{id:'unused',label:'BED file'}],
  'taffish:streams':{stdin:{formatHint:'FASTA'},stdout:{formatHint:'JSON'}},
  'taffish:form':{aliases:['inspect-all'],results:[
    {key:'table',kind:'stdout',doc:'Tabulated TSV summary'},
    {key:'unrelated',kind:'file',doc:'HTML report'}
  ]}
};
const s={key:'by-sample',label:'Summarize paired reads',doc:'Do not index the complete text.',
  context:{stdin:'unused'},inputs:[{input:'reads'}],results:['table']};
const fields=[
  {i:{id:'output','taffish:cli':{long:'--output',short:'-O',aliases:['--dest']}}},
  {i:{id:'option',inputBinding:{prefix:'--',separate:false},'taffish:choices':[{symbol:'full'}]}}
];
function version(app,commands=[],overrides={}){
  const v={app,command:'taf-'+app,version:'1.0-r1',summary:'Demo',...overrides};
  return {v,commands,item:{version:v.version,interface:commands.length?'original':null}};
}
function render(apps,localOnly=false){
  const out=new Map();
  nav({apps,localOnly,write(path,body){
    assert(!out.has(path));
    if(!path.endsWith('.json'))assert(size(body)<=CAP,path);
    out.set(path,body);
  }});
  return out;
}
test('llms.txt lists one relative resource per line and covers every discovery shard',()=>{
  const initials=[...'abcdefghijklmnopqrstuvwxyz0123456789'];
  const terms=[...initials,'中文'].map(k=>k+'demo');
  const command={p:{id:'#demo',baseCommand:terms},uses:[],fields:terms.map(id=>({i:{id}}))};
  const apps=new Map(initials.map(k=>[k,[version(k,[command],{keywords:terms})]]));
  const out=render(apps,true),manifest=out.get('llms.txt');
  const [intro,...sections]=manifest.trimEnd().split('\n## ');
  assert.match(intro,/^# TAFFISH Hub · local preview\n\n> [^\n]+\n\n/);
  assert.doesNotMatch(intro,/^Base URL:|\]\(/m);
  for(const note of ['versions[].lookup','versions[].worksheet','versions[].example_reports','status missing',
    'default_version','input_sha256','Do not send private paths'])assert(intro.includes(note),note);
  const targets=[];
  for(const section of sections){
    const [name,blank,...links]=section.split('\n');
    assert(name&&blank===''&&links[0]);
    for(const line of links.filter(Boolean)){
      const match=line.match(/^- \[[^\]]+\]\(([^)]+)\): (.+)$/);
      assert(match,line);
      assert(!match[2].includes(']('),line);
      const path=match[1];
      assert.equal(new URL(path,'file:///mirror/llms.txt').href,'file:///mirror/'+path);
      targets.push(path);
    }
  }
  const shards=[...out.keys()].filter(path=>/^ai\/(letters|topics|entries|options)\/\w+\.md$/.test(path));
  assert.equal(shards.length,initials.length+3*terms.length);
  assert.deepEqual(targets.sort(),[...shards,'ai/index.json','build-receipt.json','ai/knowledge/index.md',
    'ai/compare/index.md','data/flow-directory.json','en/ai/','zh/ai/','en/ai/tasks/','zh/ai/tasks/','en/index.html','zh/index.html'].sort());
});

test('an empty catalogue keeps the public title and omits empty letter lists',()=>{
  const manifest=render(new Map()).get('llms.txt');
  assert.match(manifest,/^# TAFFISH Hub\n\n> /);
  assert.doesNotMatch(manifest,/^## By /m);
});

test('one use supplies the same bilingual task and format leads to portal and AI',()=>{
  const hints=taskHints(p,s);
  assert.deepEqual(hints.actions,['statistics']);
  for(const term of ['fastq','statistics','stats','summary','统计','tsv','json','stdout'])assert(hints.terms.includes(term),term);
  for(const term of ['html','bed','fasta','stdin'])assert(!hints.terms.includes(term),term);
  assert(taskHints(p,{...s,context:{stdin:'required'}}).formats.includes('fasta'));
  const commands=[{p,uses:[{s}],fields}];
  const out=render(new Map([['demo',[version('demo',commands,{keywords:['legacy']}),
    version('demo',commands,{version:'2.0-r1',default:true,keywords:['modern']})]]]));
  assert.match(out.get('llms.txt'),/ai\/topics\/zh\.md/);
  assert.match(out.get('llms.txt'),/ai\/letters\/d\.md/);
  const seen=(path,term)=>{
    const line=out.get('ai/'+path+'.md').split('\n').find(line=>line.startsWith('- '+term+': '));
    assert.equal(line,'- '+term+': [demo](../demo/index.json)');
  };
  for(const term of ['fastq','fastq statistics','stats','summary','legacy','modern'])
    seen('topics/'+term[0],term);
  seen('topics/zh','统计');
  for(const term of ['inspect-all','utility','paired','by-sample'])seen('entries/'+term[0],term);
  for(const term of ['--output','-O','--dest','--full'])seen('options/'+term.replace(/^-+/,'')[0].toLowerCase(),term);
  assert.doesNotMatch([...out.values()].join('\n'),/Do not index the complete text|- --: |- -o: /);
});

test('no fabricated format-task pair across versions; metadata-only versions remain discoverable',()=>{
  const out=render(new Map([['demo',[
    version('demo',[{p,fields,uses:[{s:{...s,label:'Print records'}}]}]),
    version('demo',[{p,fields,uses:[{s:{...s,inputs:[],results:[]}}]}],{version:'2.0-r1'}),
    version('demo',[],{version:'3.0-r1',keywords:['latest']})
  ]]]));
  assert.match(out.get('ai/topics/f.md'),/- fastq: /);
  assert.doesNotMatch(out.get('ai/topics/f.md'),/- fastq statistics: /);
  assert.match(out.get('ai/topics/l.md'),/- latest: /);
  assert(!out.has('ai/compare/fastq-statistics.md'));
  assert.equal(JSON.parse(out.get('ai/demo/index.json')).default_version,null);
});

test('task comparison keeps input, possible outputs and status tied to the release; incidental counts do not become summary tasks',()=>{
  for(const label of ['Split by record count','Sample a target count','Filter by expected error counts'])
    assert(!taskHints(p,{...s,label}).actions.includes('statistics'));
  assert(taskHints(p,{...s,label:'Count alignments'}).actions.includes('statistics'));
  const apps=new Map(Array.from({length:160},(_,i)=>{
    const app='demo'+i;
    const r=version(app,[{p,uses:[{s:{...s,label:'Summarize reads\n[link](not-a-real-page)'}}],fields}],{kind:'tool',platform:['linux/amd64']});
    Object.assign(r.item,{status:'package',profile:'help-v1',revision:3});
    return [app,[r,version(app,[],{version:'2.0-r1'})]];
  }));
  const out=render(apps),seen=new Set();
  assert.match(out.get('ai/compare/index.md'),/FASTQ · Statistics and summaries \/ 统计与汇总/);
  let file='fastq-statistics.md';
  while(file){
    assert(!seen.has(file));seen.add(file);
    const page=out.get('ai/compare/'+file);
    assert.match(page,/package · help-v1 · rev 3/);
    assert.match(page,/stdin: unused · possible results: stdout/);
    assert.doesNotMatch(page,/2\.0-r1|^(\[link\]|.*possible results:.*file)/m);
    file=page.match(/\[Next\]\((.+?)\)/)?.[1];
  }
  assert(seen.size>1);
  const rows=[...seen].map(f=>out.get('ai/compare/'+f)).join('');
  assert.equal(new Set([...rows.matchAll(/- \[(demo\d+)\]/g)].map(m=>m[1])).size,160);
});

test('large postings keep every App reachable through capped Markdown continuations',()=>{
  const apps=new Map(Array.from({length:900},(_,i)=>{
    const name='demo'+i;
    return [name,[version(name,[],{keywords:['shared']})]];
  }));
  const out=render(apps),seen=new Set();
  let file='s.md',pages=0;
  while(file){
    const page=out.get('ai/topics/'+file);
    pages++;
    assert.match(page,/- shared: /);
    for(const [,name] of page.matchAll(/\[(demo\d+)\]/g))seen.add(name);
    file=page.match(/\[Next\]\((.+?)\)/)?.[1];
  }
  assert(pages>1);
  assert(out.get('llms.txt').includes('](ai/topics/s.md): '+pages+' pages.'));
  assert.deepEqual(seen,new Set(apps.keys()));
});
