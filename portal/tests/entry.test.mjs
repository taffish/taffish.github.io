import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {buildPortal} from '../index.mjs';
import {discovery} from '../geo.mjs';

const script=readFileSync(new URL('../static/assets/entry.js',import.meta.url),'utf8');
const origin='https://taffish.github.io';
function follow(params='',prefs={},entry='index.html'){
  let target;
  runInNewContext(script,{URL,
    document:{currentScript:{src:origin+'/assets/entry.js',dataset:{entry}}},
    location:{href:origin+'/'+entry+params,replace:u=>{assert.equal(u.origin,origin);target=u.pathname+u.search+u.hash}},
    localStorage:{getItem:k=>prefs[k]}});
  return target;
}
test('language priority: shared URL, current choice, existing Hub keys, English',()=>{
  const prefs={taffish_hub_locale:'zh'};
  assert.equal(follow('',prefs),'/zh/index.html');
  assert.equal(follow('?lang=en#about',prefs),'/en/index.html?lang=en#about');
  assert.equal(follow('',{...prefs,'taffish-site-language':'en'}),'/en/index.html');
  assert.equal(follow('',{...prefs,'taffish-site-language':'bogus'}),'/zh/index.html');
  assert.equal(follow('',{'taffish-hub-locale':'zh'},'flows/index.html'),'/zh/flows/index.html');
  assert.equal(follow('?lang=not-set',null),'/en/index.html?lang=not-set');
  assert.equal(follow('?lang=zh',null),'/zh/index.html?lang=zh');
  for(const q of ['?pkg=thing&ver=1.0%2Br1','?q=two+words&kind=tool&deps=1&container=1&sort=recent&page=2&per_page=50#list'])
    assert.equal(follow(q,prefs),'/zh/browse/index.html'+q);
});

test('unprefixed entry documents are complete English pages without scripts',()=>{
  const pages=new Map();
  const geo=discovery({apps:new Map(),mode:'github',write:(p,b)=>pages.set(p,b)});
  buildPortal({versions:[],rows:[],index:{packages:{}},write:geo.emit});
  for(const name of ['index.html','flows/index.html','browse/index.html']){
    const page=pages.get(name);
    assert(page.includes('<html lang="en">'));
    assert(page.includes('data-entry="'+name+'"'));
    assert(page.includes('rel="canonical" href="'+origin+'/en/'+name.replace('index.html','')+'"'));
    assert(page.includes('href="/zh/'+name+'"'));
    assert(page.includes('href="/assets/official/nav.css"'));
    assert(page.includes('<main id="content">'));
    assert.equal(page.match(/<title>(.*?)<\/title>/)[1],pages.get('en/'+name).match(/<title>(.*?)<\/title>/)[1]);
  }
});
test('the same paper, contact and distinct licenses are available in both languages',()=>{
  const pages=new Map();
  const geo=discovery({apps:new Map(),mode:'github',write:(p,b)=>pages.set(p,b)});
  const ref='a'.repeat(40),commit='b'.repeat(40);
  buildPortal({versions:[],rows:[],index:{packages:{},interface_source:{commit}},indexCommit:ref,write:geo.emit});
  for(const lang of ['zh','en']){
    const page=pages.get(lang+'/notices.html');
    for(const text of ['site-license.txt','content-license.txt','index-license.txt','catalog-license.txt',
      'lucide-LICENSE.txt','https://github.com/taffish/taffish-docs','https://taffish.com/',
      '10.1093/bioinformatics/btag825','mailto:support@taffish.com','42(12):btag825',ref+'/index/index.json',commit+'/catalog.json'])
      assert(page.includes(text),text);
    assert.match(page,/<footer class="atlas-foot hub-foot">\s*<a href="\/(?:en|zh)\/index\.html">TAFFISH Hub<\/a>\s*<nav /);
    assert.match(page,/btag825\.<\/p>\s*<p>(?:联系|Contact): <a href="mailto:support@taffish\.com">/);
    assert(!page.includes('{{'));
    assert.equal((page.match(/<footer class="atlas-foot hub-foot">/g)||[]).length,1);
    const ld=JSON.parse(page.match(/ld\+json">([^<]+)/)[1]);
    assert.equal(ld.citation.url,'https://doi.org/10.1093/bioinformatics/btag825');
  }
});
