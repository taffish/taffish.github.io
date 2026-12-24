import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {buildPortal} from '../index.mjs';
import {retainedPaths} from '../retained.mjs';

const app={app:'new-demo',version:'2.0-r2',default:false,kind:'tool',summary:'Latest <script> & $&',command:'taf-new-demo',
  updated:'2026-01-12',categories:['mixed<&','data'],keywords:['alpha'],help:true,entries:1,usages:1};
const previous={...app,version:'1.0-r1',default:true,summary:'First version',updated:'2025-01-01',help:false,entries:0,usages:0,categories:['data']};
const workflow={app:'test-flow',version:'1.0-r1',kind:'flow',command:'taf-test-flow',dependencies:['taf-new-demo'],categories:['data']};
const example={key:'sizes',label:'FASTQ statistics',doc:'Count items',context:{stdin:'unused'},
  'taffish:textRevision':1,'taffish:i18n':{'zh-CN':{sourceRevision:1,label:'统计文件'}}};
function row(v,n=1){
  return {app:v.app,version:v.version,commands:[{
    p:{id:'#test',baseCommand:['test'], 'taffish:form':{aliases:['show']}},
    slug:'test',uses:Array.from({length:n},(_,i)=>i===0?{s:example,slug:'sizes'}:
      {s:{...example,key:'s'+i,label:'FASTQ '+i,'taffish:textRevision':2},slug:'s'+i}),
    fields:[{i:{id:'size','taffish:cli':{long:'--size',short:'-s'}},slug:'size'}]
  }]};
}
function render(versions,rows,generation='fixture'){
  const pages=new Map();
  const output=buildPortal({versions,rows,generation,indexCommit:'a'.repeat(40),
    index:{generated_at:'2026-03-01',packages:{'test-flow':{latest:null,versions:{'1.0-r1':{dependencies:{'taf-new-demo':'2.0-r2'}}}}}},
    write:(name,body)=>{assert.ok(!pages.has(name),name);pages.set(name,body);}});
  for(const [page,body]of pages){
    if(!page.endsWith('.html'))continue;
    assert.doesNotMatch(body,/\{\{(?:apps|module|usage|manifest|sources)|\/Users\/|>\s*undefined\s*</);
    const legacy=[...body.matchAll(/href="https:\/\/taffish\.github\.io\/([^"]*)"/g)].map(m=>m[1]);
    if(/^(?:(?:en|zh)\/)?flows\/index\.html$/.test(page)){
      // Four topic pages, and no sample links for the synthetic releases.
      assert.equal(new Set(legacy).size,4);
      assert(!body.includes('data-example-report='));
      for(const p of legacy)assert(p==='rnaseq-flows/'||retainedPaths.has(p+(p.endsWith('/')?'index.html':'')),p);
    }else assert.deepEqual(legacy,[]);
    for(const [,raw]of body.matchAll(/(?:href|src)="([^"]+)"/g)){
      if(/^(#|https?:|mailto:)/.test(raw))continue;
      if(/^\/(?:site|content)-license\.txt$/.test(raw))continue;
      const url=new URL(raw.replaceAll('&amp;','&'),'https://site.invalid/'+page);
      if(url.pathname.includes('/apps/')){
        assert.match(url.pathname,/^\/(en|zh)\/apps\/[\w.+-]+\/(?:[\w.+-]+\/)?$/);
        const [,,,app,release]=url.pathname.split('/');
        assert(versions.some(v=>v.app===app&&(!release||v.version===release)));
        continue;
      }
      if(/^\/(?:en|zh)\/app\.html$/.test(url.pathname)){
        const q=url.searchParams,version=versions.find(v=>v.app===q.get('app')&&v.version===q.get('version'));
        assert(q.has('command')||q.has('view'),page+' should use the release landing: '+raw);
        assert.ok(version?.help,page+' '+raw);
        continue;
      }
      if(/^\/(?:llms\.txt|index-license\.txt|catalog-license\.txt|build-receipt\.json|versions\.json|data\/flow-directory\.json|data\/flow-map\.schema\.json)$/.test(url.pathname))continue;
      assert.ok(pages.has(url.pathname.slice(1)),page+' '+raw);
    }
  }
  const shard=k=>JSON.parse(pages.get('assets/search/'+k+'.js').split('Data("'+k+'",')[1].slice(0,-3));
  return {pages,output,shard};
}

test('advisory split requires a complete, consistent pair even when one count is zero',()=>{
  for(const [current,historical,total,split] of [[0,18,18,true],['2','3','5',true],[0,0,0,true],
      [2,undefined,5,false],[2,1,5,false],[-1,6,5,false],[null,5,5,false],['',5,5,false]]){
    const pages=new Map();
    buildPortal({versions:[],rows:[],index:{packages:{},counts:{latest_advisory_failed:current,
      historical_advisory_failed:historical,advisory_failed:total}},write:(p,b)=>pages.set(p,b)});
    for(const lang of ['en','zh']){
      const body=pages.get(lang+'/stats/index.html');
      const metric=(name,n)=>body.includes('<span>'+name+'</span><strong>'+n+'</strong>');
      assert(metric(lang==='zh'?'建议性检查失败总计':'Advisory failures, all releases',total));
      assert.equal(body.includes(lang==='zh'?'当前建议性检查失败':'Current advisory failures'),split);
      assert.equal(body.includes(lang==='zh'?'历史建议性检查失败':'Historical advisory failures'),split);
      if(split)assert(metric(lang==='zh'?'当前建议性检查失败':'Current advisory failures',current));
    }
  }
});
test('index projection: new App, recommendations, unresolved default, exact dependencies, no-script task links',()=>{
  const {pages,output,shard}=render([previous,app,workflow],[row(app)]);
  assert.deepEqual(output.browse.zh,{apps:2,versions:3,descriptions:1,flows:1,topics:2,usages:1});
  assert.deepEqual(output.browse.zh,output.browse.en);
  assert.match(pages.get('zh/browse/index.html'),/data-app="new-demo"[^>]*data-default="1.0-r1"/);
  assert.match(pages.get('en/flows/index.html'),/Default version Not set/);
  assert.match(pages.get('zh/index.html'),/Latest &lt;script&gt; &amp; \$&amp;/);
  assert.match(pages.get('en/index.html'),/Interface snapshot <code>fixture/);
  assert.match(pages.get('en/browse/directions/index.html'),/id="unclassified"/);
  assert.match(pages.get('zh/browse/topics/index.html'),/mixed&lt;&amp;/);
  assert.ok([...pages].some(([k,body])=>k.startsWith('en/browse/topics/t-')&&body.includes('<code>taf-new-demo</code> <code>2.0-r2</code></a>')));
  assert.match(pages.get('zh/tasks/topics/fastq/statistics/index.html'),/app=new-demo&amp;version=2.0-r2&amp;command=test&amp;usage=sizes#usage-sizes">统计文件/);
  assert.doesNotMatch(pages.get('zh/tasks/by-app/new-demo/index.html'),/version=1\.0-r1/);
  assert.deepEqual(output.search.by_kind,{app:3,command:1,usage:1,parameter:1});
  assert.ok(shard('r0').find(r=>r[0]==='usage'&&r[4]==='统计文件'&&r[5]==='FASTQ statistics'));
  const terms=Array.from({length:256},(_,n)=>Object.keys(shard('p'+n))).flat();
  for(const key of ['统计','fastq','show','!--size','!-s','@2.0-r2'])assert.ok(terms.includes(key),key);
});

test('App title, grouped uses and all versions have independent destinations, including older guides',()=>{
  const current={...app,default:true},older={...previous,default:false,help:true,entries:1,usages:1};
  const none={...current,help:false,entries:0,usages:0};
  for(const v of [current,none]){
    const {pages}=render([older,v,workflow],[row(older),...(v.help?[row(v)]:[])]);
    for(const lang of ['zh','en']){
      for(const path of ['tasks','browse']){
        const doc=pages.get(lang+'/'+path+'/index.html');
        assert(doc.includes('data-app-link href="/'+lang+'/apps/new-demo/2.0-r2/">new-demo</a>'));
        assert(doc.includes('data-uses-link="1" href="/'+lang+'/tasks/by-app/new-demo/index.html"'));
        assert(doc.includes('data-versions-link="2" href="/'+lang+'/apps/new-demo/"'));
        assert(!doc.includes('by-app/test-flow/'));
      }
      const flow=pages.get(lang+'/flows/index.html');
      assert(flow.includes('data-versions-link="1" href="/'+lang+'/apps/test-flow/"'));
      assert(!flow.includes('data-uses-link'));
      const uses=pages.get(lang+'/tasks/by-app/new-demo/index.html');
      assert(uses.includes('version=1.0-r1&amp;command=test'));
      assert.equal(uses.includes('version=2.0-r2&amp;command=test'),v.help);
    }
  }
});

test('release links are static in each language and on the three legacy pages',()=>{
  const {pages}=render([previous,app,workflow],[row(app)]);
  for(const prefix of ['','en/','zh/']){
    const root='/'+(prefix||'en/')+'apps/';
    const current=root+'new-demo/2.0-r2/', selected=root+'new-demo/1.0-r1/';
    assert(pages.get(prefix+'index.html').includes('href="'+current+'"><strong>new-demo</strong>'));
    const browse=pages.get(prefix+'browse/index.html');
    assert(browse.includes('data-app-link href="'+selected+'"'));
    assert(browse.includes('data-v="2.0-r2" href="'+current+'"'));
    const flow=pages.get(prefix+'flows/index.html');
    assert(flow.includes('data-app-link href="'+root+'test-flow/1.0-r1/"'));
    assert(flow.includes('href="'+current+'"><code>taf-new-demo 2.0-r2</code>'));
    if(!prefix)continue;
    assert(pages.get(prefix+'browse/directions/index.html').includes('href="'+selected+'">new-demo</a>'));
    assert([...pages].some(([path,html])=>path.startsWith(prefix+'browse/topics/t-')&&
      html.includes('href="'+current+'">2.0-r2</a>')));
  }
});

test('release enhancement preserves exact identities, including remounts and legacy bookmarks',()=>{
  const {pages}=render([previous],[]);
  const anchor=href=>({href,getAttribute(key){return this[key]},setAttribute(key,value){this[key]=value}});
  const untouched=['/en/apps/test/','/en/apps/test/1-r1/#reproduce','/zh/apps/test/1-r1/?view=help',
    '/zh/app.html?app=test&version=1-r1&command=one','https://outside.test/en/apps/test/1-r1/',
    '/en/apps/test/1-r1/help/','/en/apps/test/.bad/','/EN/apps/test/1-r1/'];
  const links=[anchor('/en/apps/test/1.0+build-r1/'),...untouched.map(anchor)];
  const bookmark=anchor('/en/apps/test/0.9-r1/');
  bookmark.dataset={v:'0.9-r1'};
  const template={content:{querySelectorAll:()=>[bookmark]}};
  const document={baseURI:'https://hub.test/en/browse/',getElementById:()=>null,querySelector:()=>null,
    createElement:()=>({dataset:{},querySelector:()=>null}),
    querySelectorAll:selector=>selector.startsWith('template')?[template]:links};
  const events={},window={addEventListener:(name,callback)=>events[name]=callback};
  const env={window,document,URL,URLSearchParams,location:new URL(document.baseURI)};
  for(const asset of ['locale','search-rank','directory-kit'])
    runInNewContext(String(pages.get('assets/'+asset+'.js')),env);
  assert.equal(links[0].href,'/en/app.html?app=test&version=1.0%2Bbuild-r1');
  assert.equal(bookmark.href,'/en/app.html?app=test&version=0.9-r1');
  const {bind,query}=window.directoryRanking;
  const match=bind({dataset:{app:'test',text:'{}'},querySelector:key=>
    key==='[data-app-link]'?links[0]:key.startsWith('template')?template:{append(){}}},(_,en)=>en);
  match(query('test 0.9-r1'));
  assert.equal(links[0].href,'https://hub.test/en/app.html?app=test&version=0.9-r1');
  match(query(''));
  assert.equal(links[0].href,'/en/app.html?app=test&version=1.0%2Bbuild-r1');
  links.push(anchor('/zh/apps/test/1-r1/'));
  events['atlas-content-mounted']();
  assert.equal(links.at(-1).href,'/zh/app.html?app=test&version=1-r1');
  assert.deepEqual(links.slice(1,-1).map(a=>a.href),untouched);
});

test('task pagination, language links and stale translation fallback',()=>{
  const many={...app,usages:51};
  const {pages}=render([many],[row(many,51)]);
  const listing=pages.get('zh/tasks/by-app/new-demo/page-2.html');
  assert.match(listing,/en\/tasks\/by-app\/new-demo\/page-2.html/);
  assert.match(listing,/rel="prev" href="index.html"/);
  assert.match(pages.get('zh/tasks/topics/fastq/index.html'),/FASTQ 3/);
});

test('both directories and their two bookmarks share the same controls and keep precise links',()=>{
  const {pages}=render([previous,app,workflow],[row(app)]);
  for(const prefix of ['','zh/','en/']){
    for(const path of ['browse','flows']){
      const body=pages.get(prefix+path+'/index.html');
      assert(body.startsWith('<!doctype html>'));
      assert.match(body,/class="dk-head"/);
      assert.match(body,/aria-current="page"/);
      assert.match(body,/assets\/directory-kit\.css/);
      assert.match(body,/assets\/directory-kit\.js/);
      assert.equal(body.match(/type="search"/g).length,1);
      assert.equal(body.match(/data-filter-toggle/g).length,1);
      assert.equal(body.match(/data-filter-panel hidden/g).length,1);
      assert.match(body,/class="dk-totals"/);
      assert.doesNotMatch(body,/\{\{(?:app|flow)-directory\}\}/);
      if(path==='browse'){
        assert.match(body,/data-kind-choice="tool"/);
        assert.match(body,/data-kind-choice="flow"/);
        assert.match(body,/data-topic|name="topic"/);
        assert.match(body,/mixed&lt;&amp;/);
        assert.match(body,/data-app="new-demo"[^>]*data-default="1.0-r1"/);
        assert.equal(body.match(/class="p-app"/g).length,2);
        assert.match(body,/<dd>3<\/dd>/);
      }else{
        assert.match(body,/data-area-choice="other"/);
        assert.equal(body.match(/class="fd-row"/g).length,1);
        assert.match(body,/<dd>1<\/dd>/);
      }
    }
  }
  assert.doesNotMatch(pages.get('zh/index.html'),/directory-kit/);
});

test('retirement and no-description build remove stale search and task records',()=>{
  const {pages,output,shard}=render([previous],[]);
  assert.equal(pages.has('zh/tasks/by-app/new-demo/index.html'),false);
  assert.equal(pages.has('en/tasks/topics/fastq/index.html'),false);
  assert.deepEqual(output.search.by_kind,{app:1,command:0,usage:0,parameter:0});
  assert.equal(shard('meta').v.length,1);
  assert.equal(shard('r0').length,1);
  assert.doesNotMatch(pages.get('en/browse/index.html'),/2\.0-r2|test-flow/);
  assert.throws(()=>render([previous],[row(app)]),/new-demo\/2\.0-r2/);
});
