// Independent, read-only check of a built snapshot. No renderer or ingest imports.
// node tests/lookup-audit.mjs dist-approved
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';

const [name,...extra]=process.argv.slice(2);
assert(!extra.length&&['dist-approved','.work/github/current/site'].includes(name),'Expected an isolated build or CI site');
const dir=fileURLToPath(new URL('../'+name,import.meta.url));
const site=realpathSync(dir);
const read=path=>readFileSync(join(site,path));
const json=path=>JSON.parse(read(path));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const receipt=sha(read('build-receipt.json'));
const directory=json('ai/index.json'),atlas=json('versions.json');
assert(directory.apps.length&&atlas.versions.length);
assert.equal(directory.index_commit,atlas.index_commit);
const remaining=new Map(atlas.versions.map(v=>[v.app+'/'+v.version,v]));
assert.equal(remaining.size,atlas.versions.length);
const stats={apps:directory.apps.length,versions:0,launchers:0,original_help:0,status:{},interfaces:0,
  worksheets:0,without_interface:0,guide_links:0,download_links:0,
  pages:0,max_bytes:0,total_bytes:0,commands:0,uses:0,parameters:0,aliases:0,
  shared_hints:0,shared_pages:0};
const same=(a,b,context)=>assert.deepEqual([...a].sort(),[...b].sort(),context);

// Resolve as a consumer, without using the renderer’s path helpers.
function auditWorksheet(app,v,key){
  const root='https://hub.invalid/',index=root+'ai/'+app.app+'/index.json';
  const target=new URL(v.worksheet,index);
  assert.equal(target.href,root+'data/'+key+'/record.json',key);
  assert.equal(new URL(v.worksheet,index.replace(root,root+'mirror/')).href,root+'mirror/data/'+key+'/record.json',key);
  const record=json(target.pathname.slice(1));
  assert.equal(record.schema,'hub-reproduction-worksheet/1',key);
  assert.equal(record.state,'blank',key);
  for(const k of ['input_sha256','generator','catalog','index_commit','preview','localOnly'])
    assert.equal(record.build[k],app[k],key+' '+k);
  assert.equal(record.reference.app,app.app,key);
  assert.equal(record.reference.version,v.version,key);
  assert.equal(record.reference.source_commit,v.source_commit,key);
  for(const k of ['status','profile','revision','sha256'])
    assert.equal(record.reference.description[k],v[k]??null,key+' '+k);
  const guide=new URL(v.guide,index);
  assert.equal(guide.href,root+'ai/'+key+'/index.md',key);
  const markdown=read(guide.pathname.slice(1)).toString('utf8');
  const old=[...markdown.matchAll(/\[Blank local record\]\(([^)]+)\)/g)];
  assert.equal(old.length,1,key);
  assert.equal(new URL(old[0][1],guide).href,target.href,key);
  stats.guide_links++;
  for(const lang of ['en','zh']){
    const landing=new URL(v.landing[lang],index);
    assert.equal(landing.href,root+lang+'/apps/'+key+'/',key);
    const html=read(landing.pathname.slice(1)+'index.html').toString('utf8');
    const links=[...html.matchAll(/<a\b[^>]*\sdownload=[^>]*>/g)];
    assert.equal(links.length,1,key+' '+lang);
    const href=links[0][0].match(/\shref="([^"]+)"/)[1];
    assert.equal(new URL(href,landing).href,target.href,key+' '+lang);
    stats.download_links++;
  }
  stats.worksheets++;
  if(v.status==='missing')stats.without_interface++;
}

function audit(key,v){
  assert.equal(v.interface,'../../data/'+key+'/interface.cwl.gz',key);
  assert.equal(v.lookup,v.version+'/lookup.json',key);
  const raw=gunzipSync(read('data/'+key+'/interface.cwl.gz'));
  assert.equal(sha(raw),v.sha256,key);
  const doc=JSON.parse(raw),processes=doc.$graph??[doc],entries=new Map();
  let pages=1;
  for(let i=1;i<=pages;i++){
    const path='ai/'+key+'/'+(i===1?'lookup.json':'lookup.'+i+'.json');
    const bytes=read(path),page=JSON.parse(bytes);
    assert(bytes.length<=16384,path);
    stats.pages++;stats.total_bytes+=bytes.length;
    stats.max_bytes=Math.max(stats.max_bytes,bytes.length);
    assert.equal(page.schema,'taffish-hub-lookup/1',path);
    assert.equal(page.app+'/'+page.version,key,path);
    for(const field of ['source_commit','sha256','revision','profile','status'])
      assert.equal(page[field],v[field],path+' '+field);
    if(i===1)pages=page.pages;
    assert(Number.isSafeInteger(pages)&&pages>0,path);
    assert.equal(page.pages,pages,path);
    assert.equal(page.page,i,path);
    assert.equal(page.next,i<pages?'lookup.'+(i+1)+'.json':null,path);
    const hints={};
    for(const entry of page.entries){
      for(const href of [entry.guide,...Object.values(entry.uses),...entry.parameters.map(p=>p.guide)]){
        if(href.startsWith('commands/'))continue;
        assert.match(href,/^\.\.\/read\/[0-9a-f]{24}\.md$/);
        const dest=new URL(href,'https://hub.invalid/'+path).pathname;
        assert.equal(dest,'/ai/'+page.app+'/read/'+href.split('/').at(-1));
        hints[href]=dest;
      }
      if(!entries.has(entry.id))entries.set(entry.id,[]);
      entries.get(entry.id).push(entry);
    }
    const n=Object.keys(hints).length;
    assert.deepEqual(page.shared_paths,n?hints:undefined,path);
    if(n)stats.shared_pages++;
    stats.shared_hints+=n;
    for(const dest of Object.values(hints)){
      const lines=read(dest.slice(1)).toString('utf8').split('\n');
      assert(lines.some(l=>l.startsWith('['+v.version+'](../'+v.version+'/')&&l.endsWith(' r'+v.revision+' '+v.sha256)),key+' '+dest);
    }
  }
  same(entries.keys(),processes.map(p=>p.id),key+' entries');
  assert.equal(processes.length,v.commands,key);
  let count=0;
  for(const p of processes){
    const rows=entries.get(p.id),context=key+p.id,form=p['taffish:form'];
    const uses=form.scenarios.map(s=>s.key),aliases=form.aliases??[];
    const ids=Array.isArray(p.inputs)?p.inputs.map(i=>i.id):Object.keys(p.inputs??{});
    same(rows.flatMap(r=>Object.keys(r.uses)),uses,context+' usage keys');
    same(rows.flatMap(r=>r.aliases),aliases,context+' aliases');
    same(rows.flatMap(r=>r.parameters.flatMap(group=>group.ids)),ids,context+' input IDs');
    stats.commands++;count+=uses.length;stats.parameters+=ids.length;stats.aliases+=aliases.length;
  }
  assert.equal(count,v.usages,key);
  stats.uses+=count;stats.interfaces++;
}

for(const ref of directory.apps){
  assert.match(ref.app,/^[\w][\w.+-]*$/);
  assert.equal(ref.index,ref.app+'/index.json');
  const app=json('ai/'+ref.index);
  assert.equal(app.app,ref.app);assert.equal(app.index_commit,directory.index_commit);
  assert.equal(app.versions.length,ref.version_count);
  assert.equal(app.versions.filter(v=>v.interface).length,ref.interface_count);
  for(const v of app.versions){
    const key=app.app+'/'+v.version,row=remaining.get(key);
    assert(row&&remaining.delete(key),'Duplicate or unexpected '+key);
    assert.equal(v.command,row.command,key);
    assert.match(v.source_commit,/^[a-f0-9]{40}$/,key);
    const launcher=row.command+'-v'+row.version;
    assert.equal(v.versioned_launcher,launcher.length<=255?launcher:null,key);
    if(v.original_help)assert(v.original_help.startsWith(row.repository+'/blob/'+v.source_commit+'/'),key);
    stats.versions++;stats.launchers+=Boolean(v.versioned_launcher);stats.original_help+=Boolean(v.original_help);
    assert(['catalog','package','unknown','conflict','missing'].includes(v.status),key);
    stats.status[v.status]=(stats.status[v.status]??0)+1;
    assert.equal(v.status==='package'?'bundled':v.status,row.bindingStatus,key);
    assert.equal(v.binding,row.help?row.bindingStatus:null,key);
    auditWorksheet(app,v,key);
    if(row.help)audit(key,v);
    else {assert.equal(v.interface,null,key);assert.equal(v.lookup,null,key)}
  }
}
assert.equal(remaining.size,0,'Missing versions: '+[...remaining.keys()].join(', '));
assert.equal(stats.worksheets,atlas.versions.length);
assert.equal(sha(read('build-receipt.json')),receipt);
assert.equal(realpathSync(dir),site,'Preview changed during audit');
console.log(JSON.stringify({name,receipt,...stats}));
