import assert from 'node:assert/strict';
import test from 'node:test';
import {discovery} from '../geo.mjs';

const origin='https://taffish.github.io';
const repository='https://github.com/taffish/demo',version='2.0-r2',commit='5'.repeat(40);
const route='apps/demo/'+version+'/';
const summary='Report </script><b>not markup</b> & "quoted" $&';
const group=['2.0-r1',version].map((value,i)=>({v:{
  version:value,repository,summary:i?summary:'Older description',raw:{source:{commit:i?commit:'1'.repeat(40)}}
}}));
const page=(title,meta='',footer='')=>'<html><head><title>'+title+'</title>'+
  '<link rel="alternate" hreflang="en" href="stale">'+meta+'</head>'+
  '<body><footer>'+footer+'</footer></body></html>';
const locations=xml=>Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
function structured(html){
  const blocks=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length,1);
  assert.doesNotMatch(blocks[0][1],/[<>&]/);
  return JSON.parse(blocks[0][1]);
}
function build(mode){
  const files=new Map();
  const {emit,finish}=discovery({mode,apps:new Map([['demo',group]]),
    write:(path,data)=>files.set(path,data)});
  emit('index.html',page('Home'));
  for(const lang of ['zh','en']){
    emit(lang+'/index.html',page(lang==='en'?'Home':'首页'));
    emit(lang+'/app.html',Buffer.from(page('Interactive viewer')));
    emit(lang+'/apps/demo/index.html',page('All versions'));
    emit(lang+'/'+route+'index.html',page('Demo &amp; &lt;v2&gt;',
      '<meta name="description" content="A &amp; B &quot;quoted&quot; &lt;/script&gt;">',
      '<a href="/llms.txt">AI</a>'));
  }
  return {files,stats:finish()};
}

test('release heads pair the two locales and expose the correct version, not an App default',()=>{
  const {files}=build('github');
  for(const [lang,locale,code] of [['zh','zh_CN','zh-CN'],['en','en_US','en']]){
    const html=files.get(lang+'/'+route+'index.html'),url=origin+'/'+lang+'/'+route;
    assert.doesNotMatch(html,/noindex|stale/);
    assert(html.includes('<link rel="canonical" href="'+url+'">'));
    assert.equal(html.match(/hreflang=/g).length,3);
    for(const [tag,target] of [['zh-CN','zh'],['en','en'],['x-default','en']])
      assert(html.includes('hreflang="'+tag+'" href="'+origin+'/'+target+'/'+route+'"'));
    assert(html.includes('property="og:locale" content="'+locale+'"'));
    assert(html.includes('property="og:url" content="'+url+'"'));
    assert(html.includes('type="application/json" href="/ai/demo/index.json"'));
    assert(html.includes('type="text/markdown" href="/ai/demo/'+version+'/index.md"'));
    const data=structured(html);
    assert.equal(data.url,url);
    assert.equal(data.inLanguage,code);
    assert.equal(data['@type'],'WebPage');
    assert.equal(data.mainEntity.softwareVersion,version);
    assert.equal(data.mainEntity.sameAs,repository+'/tree/'+commit);
    const app=structured(files.get(lang+'/apps/demo/index.html'));
    assert.equal(app['@type'],'CollectionPage');
    assert.equal(app.about.name,'demo');
    assert(!('softwareVersion' in app.about));
  }
});

test('data stays in JSON-LD, HTML metadata is escaped once, and the text link is not duplicated',()=>{
  const {files}=build('github'),html=files.get('en/'+route+'index.html');
  const data=structured(html);
  assert.equal(data.mainEntity.description,summary);
  assert.equal(data.name,'Demo & <v2>');
  assert.equal(data.description,'A & B "quoted" </script>');
  assert.equal(html.match(/<\/script>/g).length,1);
  assert.equal(html.match(/name="description"/g).length,1);
  assert(html.includes('content="A &amp; B &quot;quoted&quot; &lt;/script&gt;"'));
  assert.doesNotMatch(html,/&amp;amp;|<b>not markup/);
  for(const path of ['en/index.html','en/'+route+'index.html'])
    assert.equal(files.get(path).match(/<a href="\/llms.txt"/g).length,1);
  assert.match(files.get('en/index.html'),/rel="describedby" href="\/llms.txt"/);
});

test('lastmod uses dated content, not the build clock or the date of an unrelated snapshot',()=>{
  const apps=new Map([['demo',[{v:{...group[1].v,updated:'2026-10-15T00:00:00Z',bindingStatus:'package'}}]]]);
  const run=()=>{
    const files=new Map(),g=discovery({mode:'github',apps,write:(k,v)=>files.set(k,v)});
    g.emit('en/'+route+'index.html',page('Release'));
    g.emit('en/knowledge/demo/index.html',page('Review'),'2026-10-25');
    g.emit('en/knowledge/undated/index.html',page('No date'),'2026-02-30');
    g.finish();
    return files.get('sitemap.xml');
  };
  assert.deepEqual([...run().matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map(x=>x[1]),['2026-10-15T00:00:00Z','2026-10-25']);
  apps.get('demo')[0].v.bindingStatus='catalog';
  assert.doesNotMatch(run(),/2026-10-15/);
});

test('the root alias uses the default English locale without a duplicate sitemap entry',()=>{
  const {files,stats}=build('github');
  assert(files.get('index.html').includes('rel="canonical" href="'+origin+'/en/"'));
  assert.equal(structured(files.get('index.html')).inLanguage,'en');
  const expected=['en','zh'].flatMap(lang=>['','apps/demo/',route].map(path=>origin+'/'+lang+'/'+path));
  assert.deepEqual(locations(files.get('sitemap.xml')),expected.sort());
  assert.deepEqual(stats,{urls:expected.length,local:false});
  assert.equal(files.get('robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n');
});

test('dynamic shells never claim canonical versions; non-release builds opt out of indexing',()=>{
  for(const mode of ['github','local','preview',undefined]){
    const {files,stats}=build(mode);
    assert.equal(stats.local,mode!=='github');
    if(stats.local)assert.equal(files.get('robots.txt'),'User-agent: *\nDisallow: /\n');
    for(const [path,text] of files){
      if(!path.endsWith('.html'))continue;
      const shell=path.endsWith('/app.html');
      assert.equal(text.includes('name="robots" content="noindex,follow"'),shell||stats.local,path);
      if(shell)assert.doesNotMatch(text,/canonical|hreflang=|ld\+json|og:|stale/);
    }
    assert.doesNotMatch(files.get('sitemap.xml'),/app\.html/);
  }
});
