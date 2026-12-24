// Exercise the exact browser-side modules shipped in an already built site.
// No server, generator imports, baseline directory or external fixture required.
import assert from 'node:assert/strict';
import {retainedPaths} from '../portal/retained.mjs';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

assert(process.argv[2], 'Usage: node tests/render.mjs <built-site>');
globalThis.fetch=async()=>{throw Error('Unexpected network request')};
const root=realpathSync(process.argv[2]);
const files=new Set(readdirSync(root,{recursive:true}));
const read=(p,limit=Infinity)=>{
  assert(files.has(p),'Missing asset: '+p);
  const b=readFileSync(join(root,p));
  assert(b.length<=limit,'Size limit exceeded: '+p);
  return b;
};
const mod=p=>import(pathToFileURL(join(root,'assets/live/'+p+'.mjs')));
const {render}=await mod('render'),{route,livePath,virtualPath}=await mod('routes'),{createSource}=await mod('source');
const {index_commit,versions}=JSON.parse(read('versions.json'));
assert(versions.length>0);
const key=v=>v.app+'/'+v.version;
const lookup=new Map(versions.map(v=>[key(v),v]));
assert.equal(lookup.size,versions.length,'Duplicate version');
const apps=new Set(versions.map(v=>v.app));
const totals={index:index_commit,apps:apps.size,versions:0,pages:0,books:0,links:0,cwl:0,missing:0,publicPages:0,flow:0,helpV1:0,examples:0};
const sum=createHash('sha256'),paths=new Set(),targets=new Set(),reads=[];
const source=createSource((p,limit)=>{if(p.endsWith('.gz'))reads.push(p);return read(p,limit)});
const languages=['en','zh'];
for(const lang of languages)assert(files.has(lang+'/app.html'));
assert(![...files].some(p=>/\/forms\//.test(p)));
const staticApps=[...files].filter(p=>/^(zh|en)\/apps\/.*\.html$/.test(p));
assert.equal(staticApps.length,2*(apps.size+lookup.size));
for(const file of staticApps)assert.match(file,/^(zh|en)\/apps\/[\w.+-]+\/(?:[\w.+-]+\/)?index\.html$/);
function links(body,base,collect){
  const baseURL=new URL(base,'https://local.invalid/');
  for(const [,href] of body.matchAll(/\b(?:href|data-css|data-source|data-runtime)="([^"]+)"/g)){
    if(href.startsWith('#')||href.startsWith('https:')||href.startsWith('mailto:'))continue;
    const u=new URL(href.replaceAll('&amp;','&'),baseURL);
    if(u.origin!==baseURL.origin)continue;
    totals.links++;
    if(u.pathname.endsWith('/app.html')){
      const r=route(u);
      targets.add(r.base);
      if(['build','usage','parameter'].some(q=>u.searchParams.has(q)))assert.match(r.part,/^commands\//);
      if(collect&&r.part.startsWith('commands/'))collect(r);
    }else assert(files.has(decodeURIComponent(u.pathname.slice(1))+(u.pathname.endsWith('/')?'index.html':'')),'Missing '+u.pathname+' from '+base);
  }
}
for(const path of files)if(path.endsWith('.html')&&!path.endsWith('/app.html')&&!retainedPaths.has(path)){
  links(read(path).toString(),path);totals.publicPages++;
}
for(const app of apps){
  const group=await source.getApp(app);
  for(const v of group){
    const id=key(v),listed=lookup.get(id);
    assert(listed,'Unlisted version: '+id);
    for(const field of ['entries','help','usages'])assert.equal(v[field],listed[field],id+' '+field);
    totals.versions++;
    const parts=['index.html'];
    if(v.flow_map_url){parts.push('flow-map/index.html');totals.flow++}
    if(v.help){
      assert(v.entries>0,id);
      parts.push('help/index.html','help/commands/index.html','builder/index.html');
      if(v.profile==='help-v1')totals.helpV1++;
    }else totals.missing++;
    const before=reads.length,commands=new Set(),summaries=new Map();
    let guideOrder;
    // Discover child pages from the rendered command directory in both languages.
    // The loop also visits the newly appended pages. Never walk an old static tree.
    for(const part of parts)for(const lang of languages){
      const base='/'+lang+'/apps/'+id+'/'+part,link=livePath(base);
      assert.equal(virtualPath(link),base);
      assert(!paths.has(base),base);paths.add(base);
      const {body}=await render(source,route(link));
      assert(body&&!body.includes('[object Object]')&&!body.includes('<script'),base);
      sum.update(body);totals.pages++;
      if(['index.html','help/index.html','help/commands/index.html','builder/index.html'].includes(part)){
        const summary=body.match(/<p data-version-summary[^>]*>[^<]*<\/p>/g);
        assert.equal(summary?.length,1,'One shared version description: '+base);
        if(part==='index.html')summaries.set(lang,summary[0]);
        else assert.equal(summary[0],summaries.get(lang),'Description changed on '+base);
      }
      if(part==='index.html'){
        assert.equal('/'+lang+'/'+listed.url,link);
        if(v.installChain){
          assert.equal(body.match(/<code id="install-chain">([^<]+)<\/code>/)?.[1],v.installChain.join('\n'),base);
          assert.equal(v.installChain.at(-1),'taf install '+v.app+' '+v.version);
        }
        assert(body.includes('taf install '+v.app+' '+v.version+'<'),base);
        for(let i=0;i<4;i++)assert.equal(body.includes('<a data-tab="'+i+'"'),i===0||v.help,base);
        assert.equal((body.match(/<button type="button" data-tab=/g)||[]).length,v.help?0:3,base);
        assert.equal(body.includes('id="ar-missing"'),!v.help,base);
        assert(body.includes('data-version-list')&&body.includes('data-reader-back'),base);
        assert.equal(body.includes('id="app-highlights"'),!!v.highlights?.length,base);
        const picks=v.highlights??[];
        assert(picks.length<=Math.min(4,v.usages),base);
        assert.equal(new Set(picks.map(p=>p.command+'/'+p.usage)).size,picks.length,base);
        const landing=read(lang+'/apps/'+id+'/index.html').toString();
        for(const h of picks){
          const dest=livePath('/'+lang+'/apps/'+id+'/commands/'+h.command+'/index.html?usage='+h.usage+'#usage-'+h.usage);
          assert(body.replaceAll('&amp;','&').includes('href="'+dest+'"'),base+' '+dest);
          const sheet='/ai/'+id+'/commands/'+h.command+'.md';
          assert(landing.replaceAll('&amp;','&').includes('data-reader="'+dest+'"><a href="'+sheet+'"'),base+' '+dest);
        }
        assert.equal((body.match(/<option value="\/(en|zh)\/app\.html\?/g)??[]).length,group.length>1?group.length:0,base);
        assert(body.includes('/data/'+id+'/record.json'),base);
        assert.equal(body.includes('data-whole-map'),!!v.flow_map_url,base);
        assert(body.includes('id="version-tests"'),base);
        assert.equal(reads.length,before,'Overview fetched a CWL: '+base);
      }
      if(part.startsWith('commands/')){
        for(const h of v.highlights??[])if(part==='commands/'+h.command+'/index.html')
          assert(body.includes('id="usage-'+h.usage+'"'),base+' → '+h.usage);
        assert(body.includes('id="hub-form"')&&body.includes('ai-reading'),base);
        totals.books++;
        if(v.profile==='help-v1'&&lang==='en')totals.examples+=[...body.matchAll(/class="term-example"/g)].length;
      }
      if(['help/index.html','builder/index.html'].includes(part)){
        const rows=[...body.matchAll(/<li class="ug-row"[^>]*data-use-id="([^"]+)"[^>]*data-pick="(-?\d+)"[^>]*>(.*?)<\/li>/g)];
        const order=rows.map(r=>r[1]);
        assert.equal(rows.length,v.usages,base);
        assert.equal(new Set(order).size,v.usages,base);
        if(guideOrder)assert.deepEqual(order,guideOrder,base);
        guideOrder=order;
        const picks=rows.filter(r=>+r[2]>=0).sort((a,b)=>Number(a[2])-Number(b[2]));
        assert.deepEqual(picks.map(r=>+r[2]),picks.map((_,i)=>i),base);
        assert(picks.length<=8,base);
        assert.deepEqual(picks.slice(0,4).map(r=>r[1]),v.highlights.map(h=>h.command+'/'+h.usage),base);
        for(const [,uid,,li] of rows){
          const [cmd,usage]=uid.split('/');
          const actions=part==='help/index.html'?['usage','build']:['build','usage'];
          const urls=[...li.matchAll(/href="([^"]+)"/g)].map(m=>new URL(m[1].replaceAll('&amp;','&'),'https://preview.invalid/'));
          assert.equal(urls.length,2,base);
          urls.forEach((u,j)=>{
            const dest=route(u);
            assert.equal(key(dest),id);
            assert.equal(dest.lang,lang);
            assert.equal(u.searchParams.get('command'),cmd);
            assert.equal(u.searchParams.get(actions[j]),usage);
          });
        }
      }
      if(part==='help/commands/index.html'){
        const found=new Set();
        links(body,link,r=>{if(key(r)===id&&r.lang===lang)found.add(r.part)});
        assert.equal(found.size,v.entries,'Incomplete command index: '+base);
        if(lang==='en'){
          for(const p of found)commands.add(p);
          parts.push(...[...found].sort());
        }else assert.deepEqual(found,commands,base);
      }else links(body,link);
    }
    assert.deepEqual(reads.slice(before),v.help?['data/'+id+'/interface.cwl.gz']:[],id);
    totals.cwl+=reads.length-before;
  }
}
assert.equal(totals.versions,versions.length);
assert.equal(totals.books,versions.reduce((n,v)=>n+v.entries,0)*languages.length);
assert.equal(totals.pages,(totals.versions+totals.flow+3*totals.cwl)*languages.length+totals.books);
for(const target of targets)assert(paths.has(target),'Unresolved route: '+target);
if(files.has('build-receipt.json')){
  const receipt=JSON.parse(read('build-receipt.json'));
  if(receipt.ai?.examples!=null)assert.equal(totals.examples,receipt.ai.examples);
}
assert.throws(()=>route('/en/app.html?app=../bad&version=1'));
assert.throws(()=>route('/en/app.html?app=test&version=1&view=help&command=two'));
const test=versions.find(x=>x.profile==='help-v1')??versions.find(x=>x.help)??versions[0];
const r=route('/en/'+(test.help_url||test.url)),group=await source.getApp(test.app);
const v=group.find(x=>x.version===test.version);
await assert.rejects(render(source,{...r,version:'!missing'}),/Version not found/);
if(v.help){
  await assert.rejects(render(source,{...r,part:'commands/!missing/index.html'}),/Unknown (entry|command)/);
  let corrupt=true;
  const alt=createSource(p=>{const b=read(p);if(corrupt)b[10]^=1;return b});
  await assert.rejects(alt.getInterface(v),/Compressed SHA/);
  corrupt=false;assert(await alt.getInterface(v));
  for(const [field,value,reason] of [['bytes',v.manifest.bytes-1,/limit/],['interface_sha256','a'.repeat(64),/CWL SHA/]]){
    await assert.rejects(createSource(read).getInterface({...v,manifest:{...v.manifest,[field]:value}}),reason);
  }
  const bad=structuredClone(group);bad.find(x=>x.version===test.version).manifest.source_commit='!missing';
  await assert.rejects(createSource(()=>Buffer.from(JSON.stringify(bad))).getApp(v.app),/revision/);
}else await assert.rejects(render(source,{...r,part:'help/index.html'}),/No description/);
const offline=createSource(p=>new Uint8Array(read(p)));
assert.equal((await render(offline,r)).body,(await render(source,r)).body);
console.log(JSON.stringify({...totals,renderedHash:sum.digest('hex'),uniqueDestinations:targets.size,offlineEquivalent:true}));
