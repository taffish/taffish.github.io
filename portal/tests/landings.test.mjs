import assert from 'node:assert/strict';
import test from 'node:test';
import {edition} from '../../ai/identity.mjs';
import {route} from '../../runtime/live/routes.mjs';
import {landings} from '../landings.mjs';

function record(version,options={}){
  const {source,def=false,stamp=1}=options;
  const v={app:'fixture',command:'taf-fixture',version,default:def,kind:'tool',
    repository:'https://github.com/taffish/fixture',raw:{source:{commit:'c'.repeat(40)},paths:{help:'docs/help.md'}},
    summary:source?'A <script> & "B"':'Older guide',help:!!source,platform:['linux/amd64'],
    manifest:source?{source,binding:source==='catalog'?'catalog':'bundled',profile:'help-v1',description_revision:stamp}:undefined,
    usages:source?1:0,entries:source?1:0};
  const s={label:'Display <text>',level:'basic',kind:'query','taffish:textRevision':stamp,
    'taffish:i18n':{'zh-CN':{sourceRevision:1,label:'显示文本'}}};
  const commands=source?[{slug:'mode',p:{id:'#mode',baseCommand:[v.command,'show']},uses:[{s,slug:'label'}]}]:[];
  return {v,item:{...edition(v,{}),version},commands};
}

function build(...rows){
  const pages=new Map();
  landings({apps:new Map([['fixture',rows]]),write:(path,html)=>{
    assert(!pages.has(path));
    assert.match(html,/<meta name="description" content="fixture /);
    assert.doesNotMatch(html,/undefined|<script>/);
    pages.set(path,html);
    for(const [,href] of html.matchAll(/href="(\/(?:en|zh)\/app\.html\?[^"]+)"/g)){
      const r=route(href.replaceAll('&amp;','&'));
      assert.equal(path,r.lang+'/apps/'+r.app+'/'+r.version+'/index.html');
    }
  }});
  return path=>pages.get(path+'/index.html');
}

test('Bilingual static entry points pin exact evidence even for a local, non-default revision',()=>{
  const get=build(record('3.0-r1',{source:'catalog'}),record('2.0-r1',{def:true}));
  const home=get('en/apps/fixture'),old=get('zh/apps/fixture/2.0-r1'),newer=get('zh/apps/fixture/3.0-r1');
  assert.match(home,/Default release 2\.0-r1/);
  assert.match(home,/Older guide/);
  assert.doesNotMatch(home,/&lt;script&gt;/);
  assert.match(old,/暂无结构化用法/);
  assert.doesNotMatch(old,/3\.0-r1|view=help|command=mode|provenance\.json/);
  assert.match(newer,/href="\/en\/apps\/fixture\/3\.0-r1\/"/);
  assert.match(newer,/参数库 · help-v1/);
  assert.match(newer,/A &lt;script&gt; &amp; &quot;B&quot;/);
  assert.match(newer,/version=3\.0-r1&amp;command=mode&amp;usage=label#usage-label/);
  assert.match(newer,/显示文本/);
  assert.match(newer,/taf-fixture-v3\.0-r1/);
  assert.match(newer,/taf install fixture 3\.0-r1/);
  assert.match(newer,/\/blob\/c{40}\/docs\/help\.md/);
  assert.match(newer,/\/ai\/fixture\/3\.0-r1\/index\.md/);
  assert.match(newer,/\/data\/fixture\/3\.0-r1\/provenance\.json/);
  assert.match(get('en/apps/fixture/3.0-r1'),/Display &lt;text&gt;/);
});

test('Static input hints follow the exact scenario and preserve types and the original field sheet',()=>{
  const row=record('1.0-r1',{source:'catalog'}),c=row.commands[0];
  c.p.inputs=[{id:'out',type:['null','string'],default:'<value>',inputBinding:{prefix:'--out'}},
    {id:'secret',type:'long'},{id:'nested',type:'File'}];
  c.uses[0].s.common=[{input:'out'},{input:'nested',segments:['subfield']}];
  c.uses[0].s.inputs=[{input:'secret'}];
  const page=build(row)('en/apps/fixture/1.0-r1');
  assert.match(page,/out --out \[&quot;null&quot;,&quot;string&quot;\] CWL default=.*&lt;value&gt;/);
  assert.doesNotMatch(page,/secret|nested|<value>/);
  assert(page.includes('<a href="/ai/fixture/1.0-r1/commands/mode.md">#mode</a>'));
  assert(page.includes('href="/ai/fixture/1.0-r1/lookup.json"'));
  assert(page.includes('href="/data/fixture/1.0-r1/interface.cwl.gz"'));
});

test('No inferred default, no stale translation, no silent cross-version substitution',()=>{
  const a=record('2.0+ab-r1',{source:'package',stamp:2});
  const get=build(a,record('1.0-r1'));
  const home=get('zh/apps/fixture'),page=get('zh/apps/fixture/2.0+ab-r1');
  assert.match(home,/未指定默认版本/);
  assert.doesNotMatch(home,/taf install|Older guide|&lt;script&gt;/);
  assert.match(page,/version=2\.0%2Bab-r1/);
  assert.match(page,/Display &lt;text&gt;/);
  assert.doesNotMatch(page,/显示文本|本地候选/);
  a.item.source_commit='a'.repeat(40);
  assert.throws(()=>build(a),/does not match/);
  assert.throws(()=>build(record('2.0-r1',{def:true}),record('1.0-r1',{def:true})),/Multiple defaults/);
});
