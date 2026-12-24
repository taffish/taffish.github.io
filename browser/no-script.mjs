// Read the browser DOM with JavaScript disabled. No injected clipboard,
// Runtime.evaluate or direct fallback to local article text.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {origin,sha as hash,site} from './browser-kit.mjs';

// Do not treat example text or arbitrary prose inside data blocks as links.
const links = body => Array.from(body.replace(/^    .*$/gm,'').matchAll(/\[([^\]\n]*)\]\(([^)\n]+)\)/g), m=>({label:m[1],href:m[2]}));
function select(body, filter) {
  const match = links(body).find(filter);
  assert.ok(match, 'Missing link: '+filter);
  return match.href;
}
function resolve(page, href) {
  assert.ok(href && typeof href==='string');
  const u = new URL(href, page);
  assert.equal(u.origin, page.origin);
  assert.ok(!u.search && !u.hash && !u.username && !u.password);
  return u;
}
const plain = s=>s.replaceAll('\\_', '_').replaceAll('`','');
function checkFacts(body, facts) {
  for(const pattern of facts) assert.match(plain(body), pattern, 'Missing fact: '+pattern);
}
function groupFor(body,parameter){
  let group;
  for(const line of body.split('\n')){
    if(line.startsWith('[Parameters]'))group=select(line,l=>l.label==='Parameters');
    if(/^\s+\[\d+\]\s+/.test(line)&&line.trim().split(/\s+/)[1]===parameter){
      assert.ok(group,'Missing group before '+parameter);
      return group;
    }
  }
  assert.fail('Missing parameter '+parameter);
}
function verifyPage(body,item) {
  assert.ok(body.includes(item.sha256) && body.includes(item.version), 'Wrong edition');
  assert.ok(body.split('\n').some(line=>line.includes(item.version)&&line.includes(item.sha256)),'Different edition on the same page');
  assert.doesNotMatch(body,/stdin: (?:unused|required|optional) — undefined/);
}


export {links,select,resolve,plain,checkFacts,groupFor,verifyPage};

export async function disable(browser){
  const {call,go,size}=await browser.tab({clipboard:false});
  await call('Emulation.setScriptExecutionDisabled',{value:true});
  await call('Network.setCacheDisabled',{cacheDisabled:true});
  async function find(url,selector,inspect=id=>id) {
    assert.equal(url.origin,origin);
    await go(url.pathname+url.search);
    for(let i=0;i<180;i++){
      await delay(20);
      const {root}=await call('DOM.getDocument');
      if(root?.documentURL!==url.href)continue;
      // A loading document can be replaced between two CDP calls. Match
      // the requested URL and its own element, never a previous page.
      try{
        const {nodeId}=await call('DOM.querySelector',{nodeId:root.nodeId,selector});
        // Extraction must use the same live document as the match.
        if(nodeId)return await inspect(nodeId);
      }catch(e){if(!/Could not find node with given id/.test(e.message))throw e}
    }
    throw Error('Missing '+selector+' at '+url);
  }

  function reader(pages) {
    let url=new URL('/',origin);
    async function read(href,base=url){
      url=resolve(base,href);
      const path=url.pathname;
      assert.ok(pages.length<40&&!pages.some(p=>p.path===path),'cycle: '+path);
      assert.match(path,/^\/[a-zA-Z0-9_+./-]+\.(md|json|txt)$/);
      const nodeId=await find(url,'pre');
      const bytes=readFileSync(site+path);
      const expected=bytes.toString('utf8').trim();
      // A visible <pre> can contain only the first 64 KiB of a response.
      // Wait for the rest only if the observed prefix is exactly right.
      let body, polls=0;
      do{
        const {outerHTML}=await call('DOM.getOuterHTML',{nodeId});
        body=outerHTML.slice(outerHTML.indexOf('>')+1,-6)
          .replaceAll('&gt;','>').replaceAll('&lt;','<').replaceAll('&nbsp;','\u00a0').replaceAll('&amp;','&');
        if(body.trim().length>=expected.length || !expected.startsWith(body.trim()))break;
        await delay(20);
      }while(++polls<100);
      assert.equal(hash(body.trim()),hash(expected),path);
      pages.push({path,bytes:bytes.length,sha256:hash(bytes),polls});
      return body;
    }

    return {read,get current(){return url}};
  }
  return {reader,find,size,call};
}

export async function appIndex(read,app,topic){
  const start=await read('/llms.txt');
  const key=topic||app;
  const prefix='ai/'+(topic?'topics':'letters')+'/'+key[0].toLowerCase()+'.md';
  let shard=await read(select(start,x=>x.href===prefix));
  let appLink;
  for(;;){
    let source=shard;
    if(topic)source=shard.split('\n').find(x=>x.toLowerCase().startsWith('- '+topic.toLowerCase()+': '))??'';
    appLink=links(source).find(x=>x.label===app&&x.href==='../'+app+'/index.json')?.href;
    if(appLink)break;
    shard=await read(select(shard,x=>x.label==='Next'));
  }
  const info=JSON.parse(await read(appLink));
  assert.equal(info.app,app);
  return info;
}

export function filterScriptBlocks(report){
  const disabled=entry=>Array.isArray(entry)&&entry[0]===''&&entry[1]==='csp'&&entry[2]==='Script';
  report.disabledScripts=report.errors.filter(disabled);
  report.errors=report.errors.filter(x=>!disabled(x));
  assert.deepEqual(report.errors,[]);
}
