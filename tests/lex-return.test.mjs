import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const script=readFileSync(new URL('../portal/static/assets/lex-return.js',import.meta.url),'utf8');
const kit=readFileSync(new URL('../portal/static/assets/directory-kit.js',import.meta.url),'utf8');
const key='hub.lexicon.visit';
const source='https://hub.test/zh/tasks/topics/bam/qc/page-2.html?q=test%20reads#results';
const target='https://hub.test/zh/app.html?app=example&version=1-r1&command=stats&usage=file#usage-file';
const now=Date.now();

function reader({from=source,to=target,at=now,href=target,raw=JSON.stringify({from,to,at})}={}){
  const location={href};
  const listeners={}, documentElement={lang:'zh-CN'};
  const sessionStorage={
    getItem(k){assert.equal(k,key);if(raw===false)throw Error('disabled');return raw},
    removeItem(k){assert.equal(k,key);raw=null}
  };
  let trail;
  const document={
    documentElement,createElement:tag=>({tag,dataset:{}}),
    querySelector(selector){assert.ok(['#content .book .term-trail','#content .term-trail'].includes(selector));return trail}
  };
  runInNewContext(script,{location,document,URL,sessionStorage,window:{addEventListener(k,f){listeners[k]=f}}});
  return {
    storage:()=>raw,
    show(url=href,lang='zh-CN'){
      location.href=url;
      documentElement.lang=lang;
      const nodes=[];
      const back={tag:'a',dataset:{readerBack:''}};
      trail={prepend(...items){nodes.unshift(...items)},querySelector(s){return s==='[data-reader-back]'?back:nodes[0]}};
      listeners['atlas-content-mounted']?.();
      listeners['atlas-content-mounted']?.();
      return [...nodes,back].filter(n=>n.tag==='a'&&n.href);
    }
  };
}

test('consume one visit, preserving the exact query and fragment across locale remounts',()=>{
  const r=reader();
  assert.equal(r.storage(),null);
  const links=r.show();
  assert.equal(links.length,1);
  assert.equal(links[0].href,source);
  assert.equal(links[0].dataset.lexReturn,'');
  assert.match(links[0].textContent,/返回词典结果/);
  const translated=r.show(target.replace('/zh/','/en/'),'en');
  assert.match(translated[0].textContent,/Back to dictionary results/);
  assert.equal(translated[0].href,source);
  for(const [a,b] of [['stats','other'],['1-r1','1-r2'],['example','another']])
    assert.equal(r.show(target.replace(a,b)).length,0);
});

test('directory search, App, topic and paginated results return from command and parameter readers',()=>{
  for(const path of ['','index.html?q=%E7%BB%9F%E8%AE%A1','by-app/','topics/','by-app/example/index.html','topics/bam/page-2.html'])
    for(const suffix of ['','&parameter=file#parameter-file']){
      const from='https://hub.test/en/tasks/'+path;
      const href=target.split('&usage=')[0].replace('/zh/','/en/')+suffix;
      assert.equal(reader({from,to:href,href}).show(href,'en')[0].href,from);
    }
});

test('App names return to the actual directory with filters and page across tabs and versions',()=>{
  const href=target.split('&command=')[0];
  for(const [path,zh,en] of [
    ['zh/browse/index.html?q=a%20b&help=1&per_page=50&page=2','返回应用目录','Back to apps'],
    ['zh/flows/?kind=flow&reports=1&view=all&page=2#sample','返回工作流','Back to workflows'],
    ['flows/index.html','返回工作流','Back to workflows'],
    ['zh/tasks/by-app/index.html?view=apps&n=2#results','返回词典结果','Back to dictionary results'],
    ['zh/tasks/?q=sample&kind=cli','返回词典结果','Back to dictionary results']
  ]){
    const from='https://hub.test/'+path;
    const r=reader({from,to:href,href});
    assert.equal(r.storage(),null);
    for(const tab of ['','&view=help','&view=builder','&view=commands']){
      const [back]=r.show(href+tab);
      assert.equal(back.dataset.readerBack,'');
      assert.equal(back.href,from);
      assert.equal(back.textContent,'← '+zh);
      const [translated]=r.show(href.replace('/zh/','/en/').replace('1-r1','2-r1')+tab,'en');
      assert.equal(translated.href,from);
      assert.equal(translated.textContent,'← '+en);
    }
    assert.equal(r.show(href.replace('example','other')).length,0);
    assert.equal(r.show(target).length,0);
  }
});

test('directory hooks record actual same-tab App visits only, not controls, text or unrelated clicks',()=>{
  for(const page of ['browse','flows']){
    const location=new URL('https://hub.test/en/'+page+'/?page=3');
    const window={};let handler,raw;
    const sessionStorage={setItem(k,v){assert.equal(k,key);raw=v}};
    runInNewContext(kit,{window,sessionStorage,location});
    const control={setAttribute(){},addEventListener(){},querySelector:()=>control};
    const form={closest(){return {addEventListener(k,f){assert.equal(k,'click');handler=f}}},
      elements:{namedItem:()=>control,q:{value:'private'}},querySelector:()=>control,querySelectorAll:()=>[],addEventListener(){}};
    window.mountHubDirectory(form,'kind',()=>{});
    const click=(href,options={})=>handler({target:{closest:()=>Object.assign(new URL(href),{hasAttribute:()=>false})},...options});
    const href=target.split('&command=')[0].replace('/zh/','/en/');
    click(href,{ctrlKey:true});click(href,{defaultPrevented:true});click(href.replace('hub.test','unrelated.test'));click(location.href);
    assert.equal(raw,undefined);
    click(href);
    assert.ok(!raw.includes('private'));
    assert.equal(reader({raw,href}).show(href,'en')[0].href,location.href);
  }
});

test('no synthetic return link for direct, unrelated, invalid or expired visits',()=>{
  const overview=target.split('&command=')[0];
  for(const options of [
    {raw:null},{raw:false},{raw:'{'},{raw:'null'},{at:now-121000},{at:now+60000},{at:'today'},
    {href:overview},{to:target+'-x'},{from:source.replace('/zh/','/en/')},
    {from:source.replace('hub.test','other.test')},{from:source.replace('hub.test','a@hub.test')},
    {from:'https://hub.test/zh/tasks/../app.html'},{from:'https://hub.test/zh/tasks/other.html'},
    {from:'javascript:void(0)'},{from:'https://hub.test/zh/browse/index.html'}
  ])assert.equal(reader(options).show().length,0);
  for(const from of [
    'https://hub.test/zh/browse/?pkg=another','https://hub.test/en/flows/',
    'https://hub.test/zh/browse/other','https://other.test/zh/flows/','https://user@hub.test/zh/flows/'
  ])assert.equal(reader({href:overview,to:overview,from}).show().length,0);
  assert.equal(reader({href:overview,raw:null}).show().length,0);
});
