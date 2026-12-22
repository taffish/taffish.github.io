import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {key,root,sha,safe} from './common.mjs';
import {derive} from './runtime/live/render.mjs';
import {wireSteps} from './runtime/live/steps.mjs';
import {livePath} from './runtime/live/routes.mjs';
import {addInstallation} from './registry.mjs';
import {edition} from './ai/identity.mjs';
import {reportsFor,aiReports} from './portal/reports.mjs';

function material(v,x,catalog,previous){
  const path='data/'+key(v)+'/interface.cwl.gz';
  let zip;
  if(previous?.state.originals[path]===x.sha256){
    try{
      const file=join(previous.site,path);
      const st=fs.lstatSync(file);
      if(st.isFile()&&st.size<=32*1024**2){
        const b=fs.readFileSync(file);
        if(sha(b)===previous.state.digests[path])zip=b;
      }
    }catch(e){if(e.code!=='ENOENT')throw e}
  }
  zip??=gzipSync(x.bytes,{level:7});
  const m={source:x.origin,profile:x.profile,description_revision:x.revision,
    source_commit:x.commit,source_url:v.repository+'/tree/'+x.commit,
    status:x.origin,binding:x.origin==='catalog'?'catalog':'bundled',
    interface_sha256:x.sha256,review_sha256:x.reviewSha256,encoding:'gzip',file_sha256:sha(zip),
    bytes:x.bytes.length,compressed_bytes:zip.length};
  if(x.origin==='catalog')Object.assign(m,{generation:catalog.generation,manifest_url:catalog.manifestUrl,
    catalog_commit:catalog.commit,archive:x.archive,interface_path:x.interfacePath,review_path:x.reviewPath});
  if(x.origin==='package')m.interface_path='docs/interface.cwl';
  v.manifest=m;
  return {'interface.cwl.gz':zip,'provenance.json':Buffer.from(JSON.stringify(m)),...(x.review?{'review.json':x.review}:{})};
}
function maps(v,assets){
  const k=key(v),path=join(root,'maps',k);
  if(!fs.existsSync(path))return;
  const bytes=fs.readFileSync(join(path,'flow-map.json')),m=JSON.parse(bytes);
  assert(v.kind==='flow'&&m.app===v.app&&m.version===v.version&&m.commit===v.raw.source.commit&&
    m.repository===v.raw.source.repository,'Stale Flow map: '+k);
  assets.set('data/'+k+'/flow-map.json',bytes);
  v.flow_map_url='apps/'+k+'/flow-map/index.html';
  v.art={};
  for(const lang of ['zh','en']){
    const b=fs.readFileSync(join(path,lang+'.json'));
    v.art[lang]=sha(b);assets.set('art/'+k+'/'+lang+'.json',b);
  }
}
export function publicRow(v){
  const {manifest,raw,dep,resolved,art,example_reports,installChain,...row}=v;
  for(const k of ['url','help_url','commands_url','flow_map_url'])if(row[k])row[k]=livePath('/en/'+row[k]).slice(4);
  return row;
}
export async function inventory(data,previous=null){
  const {index,entries,catalog}=data, apps=new Map(),versions=[],rows=[],v1=[],lookup=new Map(),seen=new Set();
  assert(data.rows.size>0,'Empty Index');
  for(const [app,pkg] of Object.entries(index.packages)){
    safe(app);
    assert(!apps.has(app)&&Object.keys(pkg.versions).length,'Invalid package '+app);
    const group=[];apps.set(app,group);
    for(const [version,t] of Object.entries(pkg.versions)){
      const k=app+'/'+safe(version),x=entries.get(k);
      assert(!seen.has(k.toLowerCase())&&t.version_id===version,'Duplicate version '+k);
      seen.add(k.toLowerCase());
      const v={app,version,bindingStatus:data.packageStates.get(k).state,kind:t.kind,default:pkg.latest===version,url:'apps/'+k+'/index.html',
        summary:t.meta?.summary||app,updated:t.published_at,command:t.command.name,repository:t.repository_url,
        categories:t.meta?.categories||[],keywords:t.meta?.keywords||[],dependencies:Object.keys(t.dependencies||{}),
        platform:t.container?.platforms??[],image:!!t.container?.image,help:!!x,entries:0,usages:0,
        raw:Object.fromEntries(['platform','smoke','trust','repository_url','source','paths','upstream','dependencies','license','container'].filter(a=>a in t).map(a=>[a,t[a]]))};
      assert(['flow','tool'].includes(v.kind)&&[...v.categories,...v.keywords].every(s=>typeof s==='string'));
      versions.push(v);
      const dep=v.command+'/'+version;
      lookup.set(dep,lookup.has(dep)?null:{kind:v.kind,url:v.url});
      const assets=new Map();
      maps(v,assets);
      const reports=reportsFor(v);
      if(reports)v.example_reports=reports;
      let r={v,commands:[]};
      if(x){
        assert(x.profile==='help-v1'&&['catalog','package'].includes(x.origin),'Unexpected descriptor');
        assert(x.commit===t.source.commit&&x.repository===v.repository&&x.command===v.command&&sha(x.bytes)===x.sha256,k);
        for(const [name,bytes] of Object.entries(material(v,x,catalog,previous)))assets.set('data/'+k+'/'+name,bytes);
        Object.assign(v,{profile:x.profile,source:x.origin,revision:x.revision});
        r=await derive(v,x.bytes);
        r.v1=true;
        for(const c of r.commands)safe(c.slug);
        Object.assign(v,{entries:r.commands.length,usages:r.commands.reduce((n,c)=>n+c.uses.length,0),
          help_url:'apps/'+k+'/help/index.html',commands_url:'apps/'+k+'/help/commands/index.html'});
        v1.push(r);
        rows.push(r);
      }
      const item={version,default:v.default,guide:version+'/index.md',html:'../../en/'+publicRow(v).url,
        interface:x?'../../data/'+k+'/interface.cwl.gz':null,commands:v.entries,usages:v.usages};
      Object.assign(item,edition(v,t,r.doc));
      item.reproduction=version+'/reproduce.md';
      if(reports)item.example_reports=aiReports(reports);
      if(x)Object.assign(item,{sha256:x.sha256,profile:x.profile,revision:x.revision});
      Object.assign(r,{item,assets,key:k});
      group.push(r);
    }
  }
  wireSteps(v1);
  for(const r of v1)for(const c of r.commands){
    const seen=new Set();
    for(const u of c.uses)for(const {slot,hit,dest} of u.steps??[]){
      if(seen.has(slot.key))continue;
      seen.add(slot.key);
      const {declared,revision,sha256,reason,matched,chain}=hit;
      (r.v.resolved??=[]).push({entry:c.p.id,key:slot.key,dest,hit:{declared,revision,sha256,reason,matched,chain}});
    }
  }
  for(const v of versions)for(const [name,ver] of Object.entries(v.raw.dependencies||{})){
    const d=lookup.get(name+'/'+ver);
    if(d)(v.dep??=Object.create(null))[name]=d;
  }
  addInstallation(apps,versions,index);
  assert.equal(versions.length,index.counts.versions);
  assert.equal(rows.length,entries.size);
  return {apps,versions,rows,v1};
}
