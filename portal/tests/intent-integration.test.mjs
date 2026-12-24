import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {buildSearch,taskLeads} from '../search.mjs';
import lex from '../static/assets/lex-model.js';

// Synthetic projections of English-only interfaces. The search builder gets
// no translations, tags, task annotations, or aliases for the application names.
const older='1.0-r1',current='2.0-r1';
function entry(slug,...labels){
  const inputs=['-b','-B'].map((short,i)=>({id:'flag'+i,'taffish:cli':{short}}));
  return {
    slug,p:{id:'#'+slug,baseCommand:['demo',slug],inputs,'taffish:form':{aliases:[slug+'alias']}},
    fields:inputs.map(i=>({slug:i.id,i})),
    uses:labels.map((label,n)=>{
      const key='case'+n;
      return {slug:key,s:{key,label,context:{stdin:'unused'}}};
    })
  };
}
const sample=(app,version,...commands)=>({app,version,commands,item:{profile:'help-v1'}});
const rows=[
  sample('sundial',current,entry('inspect','Compute FASTA statistics')),
  sample('sundial',older,entry('inspect','Compute FASTQ statistics')),
  sample('thimble',current,entry('read','Read FASTQ files'),entry('inspect','Compute BAM statistics')),
  sample('thimble',older,entry('inspect','Read FASTQ files')),
  sample('spindle',older,entry('inspect','Read FASTQ files')),
  sample('spindle',current,entry('inspect','Compute BAM statistics')),
  sample('weaver',current,entry('change','Convert FASTA to FASTQ','Convert FASTQ to FASTA')),
  sample('copper',current,entry('scan','Index a coordinate-sorted BAM','Compute depth from a sorted BAM file'),
    entry('arrange','Sort BAM by coordinate'))
];

function engine(rows){
  const apps=new Map(),pages=new Map();
  const versions=rows.map(({app,version,commands})=>{
    const record={app,version,command:'taf-'+app,url:'apps/'+app+'/'+version+'/index.html',
      default:version===current,kind:'tool',help:true,usages:commands.reduce((n,c)=>n+c.uses.length,0)};
    if(!apps.has(app))apps.set(app,[]);
    apps.get(app).push(record);
    return record;
  });
  buildSearch({versions,apps,rows,seed:()=>'',save(){},write:(path,content)=>pages.set('/'+path,content)});
  // Exercise the real shard loader. Parse the emitted data as JSON, never
  // execute generated scripts or call the network from this test.
  const context={URL,atob,TextEncoder,setTimeout,clearTimeout,addEventListener(){},document:{
    currentScript:{src:'https://local.invalid/assets/lookup.js'},
    querySelector:()=>null,createElement:()=>({remove(){}}),
    head:{append(script){
      const {pathname}=new URL(script.src);
      const key=pathname.split('/').at(-1).slice(0,-3);
      const text=pages.get(pathname),prefix='globalThis.AtlasLookupData('+JSON.stringify(key)+',';
      assert(text?.startsWith(prefix)&&text.endsWith(');\n'),pathname);
      context.AtlasLookupData(key,JSON.parse(text.slice(prefix.length,-3)));
      script.onload();
    }}
  }};
  context.window=context;
  for(const file of ['search-rank.js','intent.js','lookup.js'])
    runInNewContext(readFileSync(new URL((file==='intent.js'?'../../runtime/':'../static/assets/')+file,import.meta.url),'utf8'),context,{filename:file});
  assert(context.HubIntent);
  const {query,load}=context.hubLookup;
  return async text=>{
    const {ids,meta,selected,apps,standalone}=await query(text),hits=[];
    for(const id of ids){
      const [kind,,command,key,,,editions]=(await load('r'+Math.floor(id/meta.b)))[id%meta.b];
      for(const v of editions)if(!selected||selected.includes(v)){
        const [app,version]=meta.v[v];
        hits.push({app,version,kind,command,key});
      }
    }
    const {use}=lex.select(await load('lex'),meta.v,{},standalone?null:ids,selected);
    const uses=use.flatMap(group=>group.map(([,v])=>meta.v[v].slice(0,2).join('/')));
    return {hits,uses,apps};
  };
}
const find=engine(rows);
test('static bilingual task leads use the matching release, prefer guide evidence, and drop withdrawn uses',()=>{
  const versions=[['demo',current,'',true],['demo',older,'',false],['other',current,'',true]];
  const records=[null,null,null,['usage','commands/arrange/index.html#usage-case0']];
  const project=hits=>taskLeads(new Map([['sort',hits]]),versions,records)[0];
  const metadata=[[0,[0],40,[],'','',[]],[2,[2],20,[],'','',[]]];
  const task=project([...metadata,[3,[1],30,[],'','',[]]]);
  assert.equal(task.zh,'排序');
  assert.equal(task.en,'sort');
  assert.deepEqual(task.usage,[{app:'demo',version:older,slug:'arrange'}]);
  assert.deepEqual(task.metadata,[{app:'other',version:current}]);
  const withdrawn=project(metadata);
  assert.deepEqual(withdrawn.usage,[]);
  assert.deepEqual(withdrawn.metadata,[{app:'demo',version:current},{app:'other',version:current}]);
});

test('a newly indexed command follows only this revision’s referenced result',async()=>{
  function snapshot(resultKey){
    const cmd=entry('metrics','Inspect FASTQ records');
    cmd.p['taffish:form'].results=[{key:'bins',doc:'Read length histogram.'},{key:'avg',doc:'Mean read length.'}];
    cmd.uses[0].s.results=[resultKey];
    return engine([...rows,sample('quartz',current,cmd)]);
  }
  const before=snapshot('avg'),after=snapshot('bins'),withdrawn=engine(rows);
  for(const q of ['FASTQ 序列长度分布','FASTQ read length histogram']){
    assert.deepEqual((await before(q)).uses,[]);
    assert.deepEqual((await after(q)).uses,['quartz/'+current]);
    assert.deepEqual((await withdrawn(q)).uses,[]);
  }
});

test('new English-only uses support both query languages without joining editions, entries or sibling uses',async()=>{
  for(const q of ['我想统计 FASTQ 文件','统计FASTQ文件','FASTQ file statistics']){
    const {hits,uses,apps}=await find(q);
    assert.deepEqual(hits[0],{kind:'usage',app:'sundial',version:older,command:'inspect',key:'case0'},q);
    assert.deepEqual(uses,['sundial/'+older],q);
    assert.equal(apps.get('sundial')?.source,'usage',q);
    assert.equal(apps.get('sundial')?.version,older,q);
    for(const name of ['spindle','thimble'])assert(!apps.has(name),q+' / '+name);
  }
  // Rebuild after removal of the only positive version: no stale postings.
  const after=engine(rows.filter(r=>r.app!=='sundial'||r.version!==older));
  const result=await after('统计 FASTQ');
  assert.deepEqual(result.uses,[]);
  assert(!result.apps.has('sundial'));
});

test('typed command modifiers stay with their own task and version on the home and lexicon index',async()=>{
  const list=[current,older].map((version,k)=>{
    const cmd=entry('arrange','Sort BAM by coordinate','Sort BAM by name');
    cmd.uses[0].s.inputs=[{input:'flag'+k}];
    cmd.uses[1].s.inputs=[{input:'flag'+(1-k)}];
    return sample('invented',version,cmd);
  });
  const select=engine([...list,sample('novel',current,entry('arrange','Sort BAM by name'))]);
  for(const query of ['按坐标排序 -b','invented 按坐标排序 -b','taf-invented-v'+current+' Sort BAM by coordinate -b']){
    const r=await select(query);
    assert.deepEqual(r.hits.map(h=>[h.app,h.version,h.key]),[['invented',current,'case0']],query);
  }
  assert.deepEqual((await select('按坐标排序 -B')).hits.map(h=>h.version),[older]);
  assert.deepEqual((await select('invented '+current+' 按坐标排序 -B')).hits,[]);
  assert.deepEqual((await select('invented 按名称排序 -b')).hits.map(h=>h.version),[older]);
  assert.deepEqual((await select('novel 按名称排序 -b')).hits,[]);
  assert.deepEqual((await select('按坐标排序 -B -b')).hits,[]);
});

test('conversion direction is tied to the individual use rather than a shared command',async()=>{
  for(const [q,key] of [['FASTQ 转 FASTA','case1'],['FASTQ to FASTA','case1'],['FASTA 转 FASTQ','case0']]){
    const {hits}=await find(q);
    assert.deepEqual(hits.filter(h=>h.kind==='usage').map(h=>[h.app,h.command,h.key]),[['weaver','change',key]],q);
  }
});

test('equal titles and keyword sets cannot merge releases with opposite transfer directions',async()=>{
  const editions=[[current,'FASTA to FASTQ'],[older,'FASTQ to FASTA']];
  const choose=engine(editions.map(([version,direction])=>{
    const process=entry('swap','Convert records');
    process.uses[0].s.doc='Convert '+direction+'.';
    return sample('lucent',version,process);
  }));
  for(const [version,direction] of editions){
    const result=await choose(direction);
    assert.deepEqual(result.uses,['lucent/'+version],direction);
    assert.equal(result.apps.get('lucent').version,version,direction);
    assert.deepEqual(result.hits.map(h=>h.version),[version],direction);
  }
});

test('requiring sorted input is not a sorting task',async()=>{
  for(const q of ['BAM 排序','sort BAM']){
    const {hits}=await find(q);
    assert.deepEqual(hits.filter(h=>h.kind==='usage').map(h=>h.command),['arrange'],q);
  }
});

test('application, version, command alias and case-sensitive flags retain exact lookup semantics',async()=>{
  const {hits}=await find('sundial');
  assert.equal(hits[0].kind,'app');
  assert.equal(hits[0].version,current);
  const named='taf-sundial-v'+older;
  const pinned=await find(named);
  assert.equal(pinned.hits[0].kind,'app');
  assert(pinned.hits.every(h=>h.app==='sundial'&&h.version===older));
  assert.deepEqual((await find('taf-sundial-v9.0-r1')).hits,[]);
  assert.equal((await find(named+' inspectalias')).hits[0].kind,'command');
  for(const [token,key] of [['-b','flag0'],['-B','flag1']])
    assert.deepEqual((await find(named+' '+token)).hits,
      [{kind:'parameter',app:'sundial',version:older,command:'inspect',key}]);
});
