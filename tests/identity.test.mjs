import assert from 'node:assert/strict';
import test from 'node:test';
import {edition,verifyEdition,verifyLookup,emitLookup} from '../ai/identity.mjs';
import {book} from '../ai/pages.mjs';
import {pack} from '../ai/pack.mjs';
import {CAP} from '../ai/text.mjs';

function fixture(version='1.2-r3',source='catalog'){
  const v={app:'fixture',command:'taf-fixture',version,kind:'tool',
    repository:'https://github.com/taffish/fixture',help:!!source,bindingStatus:source||'missing',
    raw:{source:{commit:'b'.repeat(40)},paths:{help:'docs/help.md'}}};
  if(source)v.manifest={source,redistribution:null,review_sha256:'c'.repeat(64)};
  const doc=source?{'taffish:entryCoverage':'partial'}:null;
  const item={version,...edition(v,{},doc),interface:source?'../../data/fixture/'+version+'/interface.cwl.gz':null};
  if(source)Object.assign(item,{profile:'help-v1',revision:2,sha256:'a'.repeat(64)});
  const p={id:'#main',baseCommand:['taf-fixture','--help'],label:'Read help',
    'taffish:form':{aliases:['-h']},inputs:[]};
  const s={key:'reference',label:'Read help',kind:'query',context:{stdin:'unused'},inputs:[],inputScope:'closed'};
  return {v,doc,key:'fixture/'+version,v1:true,item,commands:source?[{p,slug:'main',uses:[{s}]}]:[]};
}

function render(...items){
  const output=new Map();
  const write=(path,s)=>{assert(!output.has(path));output.set(path,s)};
  const rows=items.map(r=>{
    const files=new Map();
    book(r,(name,body)=>name.startsWith('commands/')?files.set(name.slice(9),body):write('ai/'+r.key+'/'+name,body));
    return {r,files};
  });
  pack('fixture',rows,write);
  return output;
}

test('exact installation name is separate from alias, source and redistribution status',()=>{
  const r=fixture(),{item,v,doc}=r;
  assert.equal(item.versioned_launcher,'taf-fixture-v1.2-r3');
  assert.equal(item.status,'catalog');
  assert.equal(item.redistribution,null);
  assert.equal(item.entry_coverage,'partial');
  assert(item.original_help.endsWith('/'+'b'.repeat(40)+'/docs/help.md'));
  assert.throws(()=>edition(v,{version:'1.2',release:4},doc),/components disagree/);
  v.raw.paths.help='../docs/help.md';
  assert.equal(edition(v,{version:'1.2',release:3},doc).original_help,null);
  assert.throws(()=>verifyEdition({...item,versioned_launcher:item.command},()=>{}));
});

test('no description retains pinned original help but supplies no lookup or adjacent edition',()=>{
  const r=fixture('1.2-r4',null),site=render(r),links=[];
  verifyEdition(r.item,target=>links.push(target));
  assert.equal(r.item.status,'missing');
  assert.equal(r.item.lookup,null);
  assert(!site.has('ai/'+r.key+'/lookup.json'));
  assert.match(site.get('ai/'+r.key+'/index.md'),/No interface matches this exact version/);
  assert(links.includes('/zh/apps/fixture/1.2-r4/'));
  assert(links.includes(r.item.original_help));
});

test('worksheet stays relative to the App index, including on a mirror and in a file copy',()=>{
  for(const source of ['catalog','package',null]){
    const r=fixture('1+build-r2',source),{item}=r,links=[];
    verifyEdition(item,href=>links.push(href));
    assert(links.includes(item.worksheet));
    const guide=render(r).get('ai/'+r.key+'/index.md');
    const legacy=guide.match(/\[Blank local record\]\(([^)]+)\)/)[1];
    for(const root of ['https://example.org/','https://example.org/mirror/hub/','file:///offline/hub/']){
      const direct=new URL(item.worksheet,root+'ai/fixture/index.json');
      assert.equal(direct.href,root+'data/'+r.key+'/record.json');
      assert.equal(direct.href,new URL(legacy,root+'ai/'+r.key+'/index.md').href);
    }
  }
});

test('only an absent worksheet field permits the previous app/1 layout',()=>{
  const {worksheet,...old}=fixture().item;
  const links=[];
  verifyEdition(old,href=>links.push(href));
  assert(!links.includes(worksheet));
  for(const bad of [null,undefined,'',worksheet.replace('r3/','r2/'),worksheet.replace('fixture','other'),
    '/data/fixture/1.2-r3/record.json','https://example.org/record.json',worksheet+'?other']){
    assert.throws(()=>verifyEdition({...old,worksheet:bad},()=>{}),/Unexpected worksheet URL/);
  }
});

test('zero-argument entries retain their actual IDs, alias and scenario location',()=>{
  const r=fixture(),site=render(r),path='ai/'+r.key+'/lookup.json',o=JSON.parse(site.get(path));
  assert.deepEqual(o.entries,[{id:'#main',guide:'commands/main.md',aliases:['-h'],
    uses:{reference:'commands/main.md'},parameters:[]}]);
  assert.match(site.get('ai/'+r.key+'/index.md'),/Versioned launcher: taf-fixture-v1.2-r3/);
  const json=()=>({app:r.v.app,versions:[r.item]});
  verifyLookup(o,path,link=>assert(site.has('ai/'+r.key+'/'+link)),json);
  for(const change of [{sha256:'f'.repeat(64)},{revision:1},{profile:'other'},{version:'1.2-r2'},{next:'bogus'}])
    assert.throws(()=>verifyLookup({...o,...change},path,()=>{},json));
});

test('resolve packed cross-version sheets, keep exact parameter record and edition',()=>{
  const a=fixture(),b=fixture('1.3-r1');
  b.item.sha256='d'.repeat(64);
  for(const r of [a,b])r.commands[0].p.inputs=[{id:'key',type:'string',doc:'Example text. '.repeat(150)}];
  const site=render(a,b);
  const lookup=JSON.parse(site.get('ai/'+b.key+'/lookup.json'));
  const group=lookup.entries[0].parameters[0];
  assert.deepEqual(group.ids,['key']);
  assert.deepEqual(group.records,[1]);
  assert.match(group.guide,/^\.\.\/read\//);
  const body=site.get('ai/fixture/'+group.guide.slice(3));
  assert(body.includes(b.item.sha256)&&body.includes(a.item.sha256)&&body.includes('[1] key string'));
});

test('large individual entry paginates by ID, including distinct use URLs',()=>{
  const r=fixture(),c=r.commands[0],site=new Map();
  c.uses=Array.from({length:950},(_,i)=>({s:{key:'example-'+i}}));
  c.reading={uses:c.uses.map((_,i)=>'main.u'+(i+1)+'.md'),parameters:[]};
  emitLookup(r,new Map(),(path,body)=>{assert(Buffer.byteLength(body)<=CAP);site.set(path,JSON.parse(body))});
  assert(site.size>1);
  const keys=new Map();
  let next='lookup.json',i=0;
  while(next){
    const path='ai/'+r.key+'/'+next,o=site.get(path);
    assert.equal(o.page,++i);assert.equal(o.pages,site.size);
    verifyLookup(o,path,()=>{},()=>({app:r.v.app,versions:[r.item]}));
    for(const entry of o.entries){
      assert.equal(entry.id,'#main');
      for(const [key,value] of Object.entries(entry.uses))keys.set(key,value);
    }
    next=o.next;
  }
  assert.equal(keys.size,950);
  assert.equal(keys.get('example-818'),'commands/main.u819.md');
});
