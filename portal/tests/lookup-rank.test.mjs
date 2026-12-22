import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {buildPortal} from '../index.mjs';
import lex from '../static/assets/lex-model.js';
import rank from '../static/assets/search-rank.js';

// A synthetic app, an identically versioned cross-reference and merged guides.
// Only execute the two local sources under test, not generated data scripts.
const item=(app,version,preferred,help=true)=>({app,version,command:'taf-'+app,default:preferred,
  kind:'tool',help,entries:+help,usages:+help,summary:'Toolbox demo stats',keywords:['toolbox']});
const inventory=[item('other','1.0-r1',true),item('toolbox','1.0-r1',false),
  item('toolbox','2.0-r1',true),item('toolbox','3.0-r1',false,false)];
const rows=inventory.filter(v=>v.help).map(({app,version})=>({app,version,commands:[{
  p:{id:'#stats',baseCommand:['run','stats'],'taffish:form':{aliases:['counts']}},
  slug:'stats',uses:[{slug:'sizes',s:{key:'sizes',label:app==='other'?'Toolbox demo':'Statistics from FASTQ'}}],
  fields:['-q','-Q'].map((short,i)=>({slug:'opt'+i,i:{id:'opt'+i,'taffish:cli':{short}}}))
}]}));
const pages=new Map();
buildPortal({versions:inventory,rows,write:(name,value)=>pages.set(name,value)});
const window={HubRank:rank,addEventListener(){}};
const document={
  currentScript:{src:'https://local.invalid/assets/lookup.js'},
  querySelector:()=>null,createElement:()=>({remove(){}}),
  head:{append(script){
    const key=new URL(script.src).pathname.split('/').at(-1).slice(0,-3);
    const text=pages.get('assets/search/'+key+'.js');
    const value=JSON.parse(text.slice(text.indexOf(',')+1,-3));
    ctx.AtlasLookupData(key,value);
    script.onload();
  }}
};
const ctx={window,document,URL,atob,TextEncoder,setTimeout};
runInNewContext(pages.get('assets/lookup.js').toString(),ctx);
const {query,load}=window.hubLookup;
async function find(text){
  const {ids,meta,selected,standalone}=await query(text);
  const entries=[];
  for(const id of ids){
    const [kind,,,,,title,vs]=(await load('r'+Math.floor(id/meta.b)))[id%meta.b];
    for(const v of vs)if(!selected||selected.includes(v))entries.push({kind,title,app:meta.v[v][0],version:meta.v[v][1]});
  }
  const {use}=lex.select(await load('lex'),meta.v,{},standalone?null:ids,selected);
  return {entries,uses:use.flatMap(g=>g.map(([,v])=>meta.v[v].slice(0,2).join('/')))};
}

test('application identity outranks mentions, subcommands, usage labels and a preferred edition of another App',async()=>{
  for(const q of ['toolbox','  ＴｏＯｌＢｏｘ  ','taf-toolbox','toolb','taf-toolb']){
    const {entries,uses}=await find(q);
    assert.deepEqual(entries[0],{kind:'app',title:'toolbox',app:'toolbox',version:'2.0-r1'},q);
    assert.equal(uses[0],'toolbox/2.0-r1',q);
  }
  assert((await find('toolbox')).uses.includes('other/1.0-r1'),'related hits are still discoverable');
});

test('explicit versions isolate App identity, including missing or unlisted versions',async()=>{
  for(const q of ['toolbox 1.0-r1','taf-toolbox-v1.0-r1','ToolBox v1.0-r1']){
    const {entries,uses}=await find(q);
    assert.equal(entries[0].kind,'app');
    assert(entries.every(row=>row.app==='toolbox'&&row.version==='1.0-r1'));
    assert.deepEqual(uses,['toolbox/1.0-r1']);
  }
  assert.equal((await find('toolbox 3.0-r1')).entries.length,1);
  assert.deepEqual((await find('toolbox 3.0-r1')).uses,[]);
  assert.deepEqual((await find('toolbox 9.0-r1')).entries,[]);
  assert.deepEqual((await find('taf-toolb-v1.0-r1')).entries,[]);
  assert.deepEqual((await find('toolb 1.0-r1')).entries,[]);
  assert.deepEqual((await find('1.0-r1')).uses.sort(),['other/1.0-r1','toolbox/1.0-r1']);
});

test('command and alias intent, task wording, and option case survive identity boosts',async()=>{
  for(const q of ['toolbox stats','toolbox counts','taf-toolbox-v1.0-r1 stats'])
    assert.equal((await find(q)).entries[0].kind,'command',q);
  assert.equal((await find('统计 FASTQ')).entries[0].kind,'usage');
  for(const [flag,title] of [['-q','-q'],['-Q','-Q']]){
    const {entries}=await find('taf-toolbox-v1.0-r1 '+flag);
    assert.deepEqual(entries,[{kind:'parameter',app:'toolbox',title,version:'1.0-r1'}]);
  }
});
