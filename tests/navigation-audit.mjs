// node tests/navigation-audit.mjs dist-approved
// Audit static HTML and data only: no browser, generator imports or script evaluation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=realpathSync(fileURLToPath(new URL('..',import.meta.url)));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const origin='https://preview.invalid/';
const same=(left,right,label)=>assert.deepEqual([...left].sort(),[...right].sort(),label);
const attr=(tag,key)=>new RegExp('\\s'+key+'(?:="([^"]*)")?(?=\\s|>|$)').exec(tag);
const classes=tag=>(attr(tag,'class')?.[1]??'').split(/\s+/);
const target=(tag,path)=>new URL(attr(tag,'href')?.[1]?.replaceAll('&amp;','&'),origin+path).href;
const anchors=body=>[...body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
const order=(a,b)=>Number(b.default)-Number(a.default)||
  (b.updated||'').localeCompare(a.updated||'')||a.version.localeCompare(b.version,'en');

function audit(name){
  const site=realpathSync(join(root,name));
  assert(site.startsWith(root+'/'));
  const read=path=>readFileSync(join(site,path),'utf8');
  const bytes=read('build-receipt.json'),receipt=sha(bytes),build=JSON.parse(bytes);
  const atlas=JSON.parse(read('versions.json'));
  assert.equal(build.index_commit,atlas.index_commit);
  assert.equal(build.versions,atlas.versions.length);
  const apps=new Map(),editions=new Map();
  for(const row of atlas.versions){
    const {app,version}=row,key=app+'/'+version;
    assert(!editions.has(key),key);
    editions.set(key,{expected:row.usages??0,actual:0});
    if(!apps.has(app))apps.set(app,{versions:[],families:new Set()});
    apps.get(app).versions.push(row);
  }
  assert.equal(apps.size,build.apps);
  for(const {versions} of apps.values())versions.sort(order);

  // Count each family once per App, but reconcile usage entries per exact version.
  function shard(key){
    const body=read('assets/search/'+key+'.js').trimEnd(),prefix='globalThis.AtlasLookupData("'+key+'",';
    assert(body.startsWith(prefix)&&body.endsWith(');'),key);
    return JSON.parse(body.slice(prefix.length,-2));
  }
  const {v,intents,b}=shard('meta'),{rows}=shard('lex');
  same(v.map(([app,version])=>app+'/'+version),editions.keys(),'indexed editions');
  for(const [,i,family] of rows){
    const [app,version]=v[i];
    apps.get(app).families.add(family);
    editions.get(app+'/'+version).actual++;
  }
  for(const [key,{actual,expected}] of editions)assert.equal(actual,expected,key+' usages');

  const all=[...apps.keys()];
  const lists={browse:all,flows:all.filter(k=>apps.get(k).versions[0].kind==='flow'),
    tasks:all.filter(k=>apps.get(k).families.size)};
  const directories={},leads={};
  for(const lang of ['zh','en']){
    assert(read(lang+'/app.html').length);
    const home=read(lang+'/index.html'),guide=read(lang+'/ai/index.html');
    assert(home.includes('href="/'+lang+'/ai/"'));
    assert(!home.match(/<nav data-research-hits[^>]*>[\s\S]*?<\/nav>/)?.[0].includes('/ai/'));
    same(anchors(guide).map(([,tag])=>attr(tag,'href')[1]).filter(s=>s.startsWith('/'+lang+'/apps/')),
      all.map(app=>'/'+lang+'/apps/'+app+'/'),lang+' AI directory');
    assert(guide.includes('href="/'+lang+'/ai/tasks/"'));
    const sections=[...read(lang+'/ai/tasks/index.html').matchAll(/<section id="([a-z]+)">([\s\S]*?)<\/section>/g)];
    same(sections.map(x=>x[1]),intents,lang+' tasks');
    const counts=leads[lang]={tasks:sections.length,usage:0,metadata:0};
    const blocks=new Map();
    for(const [,task,section] of sections){
      const expected=new Map(),matched=new Set();
      for(const [id,indices] of shard('t'+task)){
        const usage=id>=v.length;
        const block=Math.floor(id/b);
        if(usage&&!blocks.has(block))blocks.set(block,shard('r'+block));
        const record=usage&&blocks.get(block)[id%b];
        if(usage)assert.equal(record[0],'usage');
        for(const i of indices){
          const [name,version]=v[i],key=name+'/'+version;
          if(usage||!expected.has(name))expected.set(name,usage?'usage':'metadata');
          matched.add(key+(usage?'/'+record[1].split('/')[1]+'.md':''));
        }
      }
      for(const [,level,body] of section.matchAll(/<p data-level="(usage|metadata)">.*?<\/p><div class="ai-hits">(.*?)<\/div>/g)){
        for(const [,pair] of body.matchAll(/<span>(.*?)<\/span>/g)){
          const links=anchors(pair).map(([,tag])=>attr(tag,'href')[1]);
          const [,name,version]=links[0].match(new RegExp('^/'+lang+'/apps/([^/]+)/([^/]+)/$'));
          assert.equal(expected.get(name),level,task+' '+name);
          const key=name+'/'+version;
          assert.equal(links.length,level==='usage'?2:1);
          if(level==='usage')assert(links[1].startsWith('/ai/'+key+'/commands/'));
          assert(matched.has(key+(level==='usage'?'/'+links[1].split('/').pop():'')),task+' '+key);
          expected.delete(name);
          counts[level]++;
        }
      }
      assert.equal(expected.size,0,lang+' '+task);
    }
    for(const [app,{versions,families}] of apps){
      const path=lang+'/apps/'+app+'/index.html';
      const listing=read(path).match(/<ul class="listing">([\s\S]*?)<\/ul>/)?.[1];
      assert(listing,path);
      same(anchors(listing).map(([,tag])=>target(tag,path)),
        versions.map(x=>origin+lang+'/apps/'+app+'/'+x.version+'/'),path);
      if(!families.size)continue;
      const uses=lang+'/tasks/by-app/'+app+'/index.html';
      const totals=read(uses).match(/<dl class="dk-totals">([\s\S]*?)<\/dl>/)?.[1];
      const label=lang==='zh'?'用法组':'Usage groups';
      assert(totals?.includes('<dt>'+label+'</dt><dd>'+families.size.toLocaleString('en-US')+'</dd>'),uses);
    }
  }

  function check(prefix,dir){
    const lang=prefix||'en/',path=prefix+dir+'/index.html',body=read(path);
    const stats=directories[path]={names:0,uses:0,versions:0};
    const seen=new Set(),isDict=dir==='tasks';
    const section=isDict?body.match(/<ul class="[^"]*\blookup-apps\b[^"]*">([\s\S]*?)<\/ul>/)?.[1]:body;
    assert(section!==undefined,path);
    const items=isDict?section.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/g):
      section.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g);
    for(const [,container,inner] of items){
      if(!isDict&&!classes(container).includes(dir==='browse'?'p-app':'fd-row'))continue;
      const app=attr(container,'data-app')?.[1],label=path+' '+app;
      assert(apps.has(app)&&!seen.has(app),label);
      seen.add(app);
      const {versions,families}=apps.get(app),links=anchors(inner);
      function verify(key,href,count){
        const found=links.filter(([,tag])=>attr(tag,key)),where=label+' '+key;
        assert.equal(found.length,count===0?0:1,where);
        if(!found.length)return;
        const [,tag,text]=found[0];
        assert.equal(target(tag,path),origin+lang+href,where);
        const visible=text.replace(/<[^>]*>/g,'').replaceAll(',','');
        if(count===undefined)assert(visible.includes(app),where);
        else{
          assert.equal(attr(tag,key)[1],String(count),where);
          assert(visible.match(/\d+/g)?.includes(String(count)),where+' visible count');
        }
      }
      verify('data-app-link','apps/'+app+'/'+versions[0].version+'/');
      verify('data-versions-link','apps/'+app+'/',versions.length);
      verify('data-uses-link','tasks/by-app/'+app+'/index.html',families.size);
      if(!isDict){
        const releases=links.filter(([,tag])=>attr(tag,'data-v'));
        assert.deepEqual(releases.map(([,tag])=>[attr(tag,'data-v')[1],target(tag,path)]),
          versions.map(v=>[v.version,origin+lang+'apps/'+app+'/'+v.version+'/']),label+' releases');
      }
      stats.names++;
      stats.versions++;
      if(families.size)stats.uses++;
    }
    same(seen,lists[dir],path+' App coverage');
  }
  for(const prefix of ['zh/','en/',''])for(const dir of Object.keys(lists))
    if(prefix||dir!=='tasks')check(prefix,dir);

  assert.equal(sha(read('build-receipt.json')),receipt,'changed during audit');
  assert.equal(realpathSync(join(root,name)),site,'preview pointer changed during audit');
  return {name,receipt,index:atlas.index_commit,versions:editions.size,apps:apps.size,flows:lists.flows.length,
    withUsages:lists.tasks.length,withoutUsages:apps.size-lists.tasks.length,entries:rows.length,
    groups:all.reduce((n,k)=>n+apps.get(k).families.size,0),directories,leads};
}

const args=process.argv.slice(2);
assert(args.length&&args.every(name=>['dist-approved'].includes(name)));
const folder=join(root,'evidence');
mkdirSync(folder,{recursive:true});
assert.equal(realpathSync(folder),folder);
const report={passed:false,sites:[]};
const file=join(folder,'navigation-audit-'+Date.now()+'-'+process.pid+'.json');
try{
  for(const site of args)report.sites.push(audit(site));
  report.passed=true;
}catch(e){report.failure=e.stack;throw e}
finally{
  writeFileSync(file,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(file,JSON.stringify(report.sites));
}
