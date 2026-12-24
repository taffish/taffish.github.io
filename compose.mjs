import fs from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {root,files,writer,sha,relPath,contentDigest} from './common.mjs';
import {publicRow} from './inventory.mjs';
import {book} from './ai/pages.mjs';
import {pack} from './ai/pack.mjs';
import {nav} from './ai/nav.mjs';
import {coverage} from './ai/coverage.mjs';
import {worksheet} from './ai/record.mjs';
import {buildPortal} from './portal/index.mjs';
import {discovery} from './portal/geo.mjs';
import {landings,highlights} from './portal/landings.mjs';
import {localized} from './portal/text.mjs';
import {repeatGuide} from './portal/repeat.mjs';
import {knowledge} from './portal/knowledge.mjs';
import {aiGuide} from './portal/ai-guide.mjs';
import {order} from './runtime/live/overview.mjs';
const counts=()=>({files:0,bytes:0,apps:0,versions:0,missing:0,unknown:0,conflict:0,helpV1:0,commands:0,uses:0,examples:0,parameters:0,sharedDefinitions:0,stepLinks:0,manualSteps:0,
  totalUses:0,shownExamples:0,allExamples:0,allParameters:0,sharedBytes:0,sharedBundles:0,sharedEntries:0});

function family(app,group,write){
  const parts=[],ai=counts();
  for(const r of group){
    for(const [path,b] of r.assets)if(!path.endsWith('/provenance.json'))write(path,b);
    const files=new Map();parts.push({r,files});
    write('ai/'+r.key+'/reproduce.md',repeatGuide(r));
    const defs=book(r,(path,s)=>{
      if(!path.startsWith('commands/'))return write('ai/'+r.key+'/'+path,s);
      const file=path.slice(9);
      assert(!files.has(file),file);
      files.set(file,s);
    });
    ai.versions++;
    if(!r.v.help){ai[r.item.status]++;continue}
    if(r.v1){ai.helpV1++;ai.commands+=r.commands.length;ai.sharedDefinitions+=defs}
    for(const c of r.commands){
      ai.allParameters+=c.p.inputs.length;
      if(r.v1)ai.parameters+=c.p.inputs.length;
      for(const u of c.uses){
        ai.totalUses++;ai.allExamples+=u.s.examples?.length??0;
        if(u.s.examples?.length)ai.shownExamples++;
        if(r.v1){ai.uses++;ai.examples+=u.s.examples?.length??0}
        for(const st of u.steps??[])ai[st.dest?'stepLinks':'manualSteps']++;
      }
    }
  }

  const {saved,groups,entries}=pack(app,parts,write);
  return {...ai,sharedBytes:saved,sharedBundles:groups,sharedEntries:entries};
}
export function compose({data,tree,site,previous,generator,input,mode}){
  const {apps,versions,rows,v1}=tree,{catalog,index,indexCommit,indexSha,preview}=data;
  const generation=catalog?.generation??null;
  const ai=counts(),put=writer(site);
  const digests={},families={},rebuilt=[],reused=[],originals={};
  function write(p,b){
    put(p,b);digests[p]=sha(b);
    if(p.startsWith('ai/')||p==='llms.txt'){ai.files++;ai.bytes+=Buffer.byteLength(b)}
  }
  for(const p of files(join(root,'runtime')))if(p!=='intent.js')write('assets/'+p,fs.readFileSync(join(root,'runtime',p)));
  const geo=discovery({apps,write,mode});
  for(const lang of ['en','zh'])geo.emit(lang+'/app.html',fs.readFileSync(join(root,'shells',lang+'.html')));
  for(const p of ['catalog-license.txt','index-license.txt'])write(p,fs.readFileSync(join(root,'shells',p)));
  write('site-license.txt',fs.readFileSync(join(root,'LICENSE')));
  write('content-license.txt',fs.readFileSync(join(root,'CONTENT-LICENSE')));
  write('data/flow-map.schema.json',fs.readFileSync(join(root,'maps/flow-map.schema.json')));
  for(const [app,group] of apps){
    group.sort((a,b)=>order(a.v,b.v));
    const build={index_commit:indexCommit,catalog:generation,input_sha256:input,generator,localOnly:mode!=='github',preview};
    for(const r of group)write('data/'+r.key+'/record.json',JSON.stringify(worksheet(r,build),null,2)+'\n');
    // A new catalog pointer must refresh attribution, not every unchanged book.
    // Overview and static summary share the same small sample. No CWL fetch on entry.
    write('catalog/'+app+'.json',JSON.stringify(group.map(r=>({
      ...r.v,launcher:r.item.versioned_launcher,
      highlights:r.v.help?highlights(r).map(({c,u})=>{
        const label=localized(u.s,'en')||u.s.key,zh=localized(u.s,'zh');
        return {command:c.slug,usage:u.slug,label,zh:zh&&zh!==label?zh:undefined,
          title:[].concat(c.p.baseCommand||c.p.id).join(' ')};
      }):[]
    }))));
    const projected=group.map(r=>{
      const {manifest,...v}=r.v;
      if(manifest)originals['data/'+r.key+'/interface.cwl.gz']=manifest.interface_sha256;
      const {generation,manifest_url,catalog_commit,...origin}=manifest||{};
      const assets=[];
      for(const [p,b] of r.assets){
        if(p.endsWith('/provenance.json'))write(p,b);
        else assets.push([p,sha(b)]);
      }
      return [v,origin,r.item,assets];
    });
    const stamp=sha(JSON.stringify([generator,projected]));
    const last=previous?.state.families[app];
    const paths=[],emit=(name,b)=>{paths.push(name);write(name,b)};
    let stats;
    let cached;
    if(last?.stamp===stamp){
      try{
        cached=last.paths.map(p=>{
          const file=join(previous.site,relPath(p));
          assert(fs.lstatSync(file).isFile());
          const bytes=fs.readFileSync(file);
          assert.equal(sha(bytes),previous.state.digests[p],p);
          return [p,bytes];
        });
      }catch{console.warn('Rebuilding damaged family:',app)}
    }
    if(cached){
      for(const [p,bytes] of cached)emit(p,bytes);
      stats=last.stats;reused.push(app);
    }else{
      stats=family(app,group,emit);rebuilt.push(app);
    }
    families[app]={stamp,paths,stats};
    for(const [k,n] of Object.entries(stats))ai[k]+=n;
  }
  ai.apps=apps.size;
  nav({write,apps,versions,indexCommit,generation,interfaceSource:index.interface_source,preview,localOnly:mode!=='github',input,generator});
  write('versions.json',JSON.stringify({schema:'atlas/1',index_commit:indexCommit,index_sha256:indexSha,generation,
    versions:versions.map(publicRow),locales:['zh','en'],url_base:'{locale}/'}));
  const {leads}=buildPortal({write:geo.emit,versions,rows,index,indexCommit,generation,compare:true});
  landings({apps,write:geo.emit});
  aiGuide({apps,leads,write:geo.emit});
  const evidence=knowledge(geo.emit);
  const discoveryInfo=geo.finish();
  for(const [path,b] of data.retained??[])write(path,b);
  const receipt={schema:'hub-forge/1',index_commit:indexCommit,index_sha256:indexSha,generation,manifest_url:catalog?.manifestUrl??null,
    index_content_sha256:contentDigest(index),
    manifest_sha256:catalog?.manifestSha256??null,interface_source:index.interface_source??null,
    input_sha256:input,generator,discovery:discoveryInfo,apps:apps.size,versions:versions.length,help:rows.length,v1:v1.length,
    coverage:coverage([...apps.values()].flatMap(group=>group.map(r=>r.item))),evidence,
    retained:data.retained?.size??0,retainedBytes:[...data.retained?.values()??[]].reduce((n,b)=>n+b.length,0),
    bundled:rows.filter(r=>r.v.manifest.source==='package').length,steps:ai.stepLinks,ai,localOnly:mode!=='github',preview,
    payload_sha256:sha(JSON.stringify(Object.entries(digests).sort(([a],[b])=>a<b?-1:a>b?1:0)))};
  write('build-receipt.json',JSON.stringify(receipt)+'\n');
  return {state:{schema:'forge-cache/2',mode,input,generator,digests,families,originals},receipt,rebuilt,reused};
}
