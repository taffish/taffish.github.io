// node tests/lexicon-audit.mjs dist-approved
// Parse the published data envelopes as JSON. Never execute index shards.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import model from '../portal/static/assets/lex-model.js';

const root=realpathSync(fileURLToPath(new URL('..',import.meta.url)));
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b,key)=>assert.deepEqual([...a].sort(),[...b].sort(),key);
const unique=(set,k,where)=>{
  assert(!set.has(k),'duplicate '+k+' in '+where);
  set.add(k);
};
const links=html=>[...html.matchAll(/<a\b[^>]* href="([^"]+)"/g)].map(m=>m[1].replaceAll('&amp;','&'));
const page=n=>n===1?'index.html':'page-'+n+'.html';
const groupKey=urls=>JSON.stringify(urls);

function audit(name){
  const site=realpathSync(join(root,name));
  assert(site.startsWith(root+'/'));
  const read=p=>readFileSync(join(site,p));
  const html=p=>read(p).toString('utf8');
  const receipt=sha(read('build-receipt.json'));
  const build=JSON.parse(read('build-receipt.json'));
  const atlas=JSON.parse(read('versions.json'));
  assert.equal(build.index_commit,atlas.index_commit);
  assert.equal(build.versions,atlas.versions.length);
  const engine='assets/lex-model.js';
  assert.equal(sha(read(engine)),sha(readFileSync(join(root,'portal/static',engine))));
  function shard(key){
    const txt=html('assets/search/'+key+'.js').trimEnd();
    const prefix='globalThis.AtlasLookupData("'+key+'",';
    assert(txt.startsWith(prefix)&&txt.endsWith(');'),key);
    return JSON.parse(txt.slice(prefix.length,-2));
  }
  const {v:versions,b}=shard('meta'),data=shard('lex');
  const blocks=readdirSync(join(site,'assets/search')).filter(s=>/^r\d+\.js$/.test(s));
  const records=[];
  assert(Number.isSafeInteger(b)&&b>0&&blocks.length);
  for(let n=0;n<blocks.length;n++){
    const r=shard('r'+n);
    assert(r.length>0&&r.length<=b&&(n===blocks.length-1||r.length===b),'r'+n);
    records.push(...r);
  }
  const editions=new Map(atlas.versions.map(v=>[v.app+'/'+v.version,v]));
  assert.equal(versions.length,editions.size);
  assert.equal(versions.length,atlas.versions.length);
  const counts=versions.map(([app,version,path,preferred],i)=>{
    const key=app+'/'+version,v=editions.get(key);
    assert(v&&editions.delete(key),key);
    assert.equal(path,'apps/'+key+'/index.html',key);
    assert.equal(preferred,!!v.default,key);
    assert.equal(!!data.editions[i],!!(v.entries||v.usages),key);
    if(data.editions[i])assert.equal(data.editions[i].kind,v.kind,key);
    return {key,expected:v,app:0,command:0,usage:0,parameter:0};
  });
  const projected=new Set(),paths=new Map(),urls=new Set();
  for(const [id,r] of records.entries()){
    const [kind,rel,,,zh,en,ids]=r;
    assert(['app','command','usage','parameter'].includes(kind)&&ids.length&&zh&&en,'record '+id);
    assert.equal(ids.length,new Set(ids).size,'record versions '+id);
    if(kind==='command'||kind==='parameter')
      assert.deepEqual(data.sets[data.references[id]-1],ids,'reference '+id);
    else assert(!data.references[id],'unexpected reference '+id);
    for(const v of ids){
      counts[v][kind]++;
      if(kind!=='usage')continue;
      const [,command,usage]=rel.match(/^commands\/([^/]+)\/index\.html#usage-(.+)$/)??[];
      assert(command&&usage,rel);
      const q=new URLSearchParams({app:versions[v][0],version:versions[v][1],command,usage});
      const url='app.html?'+q+'#usage-'+usage;
      unique(urls,url,'usage shards');
      const key=id+':'+v;
      projected.add(key);
      paths.set(key,url);
    }
  }
  for(const {key,expected,command,usage,app} of counts){
    assert.equal(app,1,key+' application');
    assert.equal(usage,expected.usages??0,key+' uses');
    assert.equal(command,expected.entries??0,key+' commands');
  }

  // Independent membership and family reconstruction. Compare the browser
  // selector with this before checking the static pagination in both locales.
  const scopes=new Map(),families=new Map(),keys=new Set(),formats=new Set(),outputs=new Set();
  function scope(dir,filters,row){
    if(!scopes.has(dir))scopes.set(dir,{filters,members:new Set()});
    unique(scopes.get(dir).members,row[0]+':'+row[1],dir);
  }
  for(const row of data.rows){
    const [id,v,family,fact]=row,key=id+':'+v,r=records[id];
    assert(projected.delete(key),'duplicate or missing usage '+key);
    const app=versions[v][0],identity=JSON.stringify([app,r[1],r[4],r[5]]);
    if(!families.has(family)){
      families.set(family,identity);
      unique(keys,identity,'usage families');
    }
    assert.equal(families.get(family),identity,key);
    const [mentions,actions,,results]=data.facts[fact];
    for(const output of results)outputs.add(output);
    scope('by-app/'+app,{app},row);
    for(const format of Object.keys(mentions)){
      formats.add(format);
      scope('topics/'+format,{format},row);
      for(const task of actions)scope('topics/'+format+'/'+task,{format,task},row);
    }
  }
  assert.equal(projected.size,0,'missing rows from lex.js');
  same(formats,data.formats,'format options');
  same(outputs,data.results,'result options');
  const pages=new Set(['index.html']),languages={};
  for(const [dir,s] of scopes){
    const comparison=!!s.filters.task;
    const {use}=model.select(data,versions,s.filters,null,null,comparison);
    const members=new Set(),groups=new Set(),familiesHere=new Set();
    for(const g of use){
      if(comparison)assert.equal(g.length,1,dir);
      else unique(familiesHere,g[0][2],dir);
      const targets=g.map(([id,v,f])=>{
        assert.equal(f,g[0][2],dir);
        const key=id+':'+v;
        unique(members,key,dir);
        return paths.get(key);
      });
      unique(groups,groupKey(targets),dir);
    }
    same(members,s.members,dir+' filtered membership');
    s.groups=groups;
    s.total=Math.ceil(groups.size/50);
    for(let n=1;n<=s.total;n++)pages.add(dir+'/'+page(n));
  }
  for(const lang of ['zh','en']){
    const prefix=lang+'/tasks/';
    const files=readdirSync(join(site,prefix),{recursive:true}).filter(f=>f.endsWith('.html'));
    same(files,pages,prefix+' all pages');
    const home=html(prefix+'index.html');
    const sections=[...home.matchAll(/<section data-section="([^"]+)">([\s\S]*?)<\/section>/g)];
    same(sections.map(m=>m[1]),['apps','formats','tasks'],prefix+' sections');
    const index=sections.flatMap(([,key,body])=>links(body).filter(link=>
      key!=='apps'||link.startsWith('/'+prefix+'by-app/')).map(href=>{
      const link=key==='apps'?href.slice(prefix.length+1):href;
      const type=link.startsWith('by-app/')?'apps':link.split('/').length===4?'tasks':'formats';
      assert.equal(key,type,prefix+link);
      return link;
    }));
    same(index,[...scopes.keys()].map(k=>k+'/index.html'),prefix+' directories');
    const stats=languages[lang]={pages:files.length,groups:0,links:0,comparisons:0};
    for(const [dir,{filters,groups,total}] of scopes){
      const found=new Set();
      for(let n=1;n<=total;n++){
        const path=prefix+dir+'/'+page(n),body=html(path);
        const frame=body.match(/<div [^>]*data-lexicon\b[^>]*>/)?.[0];
        assert(frame,path+' missing dictionary scope');
        for(const key of ['app','format','task'])assert(frame.includes('data-'+key+'="'+(filters[key]||'')+'"'),path+' '+key);
        const counts=body.match(/<ul class="lookup-list">([\s\S]*?)<\/ul>/)?.[1];
        assert(counts,path);
        const rows=[...counts.matchAll(/<li>([\s\S]*?)<\/li>/g)];
        assert.equal(rows.length,Math.min(50,groups.size-(n-1)*50),path);
        const pager=body.match(/<nav class="lookup-pager">([\s\S]*?)<\/nav>/)?.[1]??'';
        const expected=[...(n>1?[page(n-1)]:[]),...(n<total?[page(n+1)]:[])];
        assert.deepEqual(links(pager),expected,path+' pagination');
        for(const [,row] of rows){
          const all=links(row),targets=all.filter(s=>s.startsWith('/'+lang+'/app.html?')).map(s=>s.slice(lang.length+2));
          assert(targets.length,path);
          assert.equal(row.includes('class="task-facts"'),!!filters.task,path);
          if(filters.task){
            const q=new URL(targets[0],'https://preview.invalid/').searchParams;
            assert.equal(targets.length,1,path);
            const guide='/ai/'+q.get('app')+'/'+q.get('version')+'/index.md';
            assert.deepEqual(all.slice(1),[guide],path+' guide');
            stats.comparisons++;
          }else assert.equal(all.length,targets.length,path);
          const key=groupKey(targets);
          assert(groups.has(key),path+' unexpected group '+key);
          unique(found,key,path);
          stats.links+=targets.length;
        }
      }
      assert.equal(found.size,groups.size,prefix+dir);
      stats.groups+=found.size;
    }
  }
  assert.equal(sha(read('build-receipt.json')),receipt,'changed during audit');
  assert.equal(realpathSync(join(root,name)),site,'preview pointer changed during audit');
  return {name,receipt,index:atlas.index_commit,versions:counts.length,withUsages:counts.filter(c=>c.usage).length,
    shards:blocks.length,records:records.length,uses:data.rows.length,families:families.size,formats:formats.size,
    directories:scopes.size,languages};
}

const args=process.argv.slice(2);
assert(args.length&&args.every(name=>['dist-approved'].includes(name)));
const folder=join(root,'evidence');
mkdirSync(folder,{recursive:true});
assert.equal(realpathSync(folder),folder);
const report={passed:false,sites:[]};
const file=join(folder,'lexicon-audit-'+Date.now()+'-'+process.pid+'.json');
try{
  for(const site of args)report.sites.push(audit(site));
  report.passed=true;
}catch(e){report.failure=e.stack;throw e}
finally{
  writeFileSync(file,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(file,JSON.stringify(report.sites));
}
