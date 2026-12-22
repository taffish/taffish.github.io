import fs from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {files,key,sha,contentDigest} from './common.mjs';
import {CAP} from './ai/text.mjs';
import {verifyLookup,verifyEdition} from './ai/identity.mjs';
import {canonical,publicSite} from './portal/geo.mjs';
import {route} from './runtime/live/routes.mjs';
import {retainedPaths,validateBlob} from './portal/retained.mjs';
import {reportsFor,aiReports} from './portal/reports.mjs';

const isAI=p=>p.startsWith('ai/')||p==='llms.txt';
export function verify(site,state,expected){
  assert.equal(state.schema,'forge-cache/2');
  const all=new Set(files(site)),get=p=>fs.readFileSync(join(site,p)),json=p=>JSON.parse(get(p));
  assert.deepEqual([...all],Object.keys(state.digests).sort(),'Files added or missing');
  const info=json('build-receipt.json'),book=json('versions.json'),directory=json('ai/index.json');
  assert.equal(info.schema,'hub-forge/1');
  assert.match(info.index_content_sha256,/^[0-9a-f]{64}$/);
  assert.equal(info.input_sha256,state.input);
  assert.equal(info.generator,state.generator);
  assert.equal(info.localOnly,state.mode!=='github');
  assert.equal(info.preview,state.mode==='preview');
  assert(!info.retained||info.retained===retainedPaths.size&&[...retainedPaths].every(p=>all.has(p)));
  assert.equal(book.index_commit,info.index_commit);
  assert.equal(directory.index_commit,info.index_commit);
  assert.deepEqual(directory.interface_source,info.interface_source);
  assert.equal(info.generation,info.interface_source?.commit??null);
  assert.equal(info.manifest_sha256,info.interface_source?.manifest.sha256??null);
  if(expected){
    assert.equal(info.index_content_sha256,contentDigest(expected.index),'Wrong Index content');
    assert.deepEqual(info.interface_source,expected.index.interface_source??null);
    assert.equal(expected.rows.size,info.versions);
    assert.equal(expected.entries.size,info.help);
  }
  assert.equal(directory.apps.length,info.apps);
  function verifyScope(d){
    assert.equal(d.scope,'catalogue-only');
    assert.equal(d.preview,info.preview);
    assert.equal(d.localOnly,info.localOnly);
    for(const k of ['input_sha256','generator'])assert.equal(d[k],info[k]);
    for(const k of ['local_installation','local_interface','execution'])assert.equal(d[k],'unknown');
  }
  verifyScope(directory);
  const index=new Map(book.versions.map(v=>[key(v),v]));
  assert.equal(index.size,info.versions);
  assert.equal(book.versions.length,info.versions);
  let total=0,aiBytes=0,md=0,links=0,max=0,html=0,help=0,v1=0;
  const payload=[],graph=new Map(),seen=new Set();
  const urls=new Set();
  const robots=get('robots.txt').toString();
  assert.equal(robots,info.localOnly?'User-agent: *\nDisallow: /\n':'User-agent: *\nAllow: /\nSitemap: '+publicSite+'/sitemap.xml\n');
  const search='assets/search/',meta=get(search+'meta.js').toString();
  const manifest=JSON.parse(meta.slice(meta.indexOf(',')+1,-3)).integrity;
  assert.deepEqual(Object.keys(manifest).sort(),[...all].filter(p=>p.startsWith(search)&&p!==search+'meta.js')
    .map(p=>p.slice(search.length,-3)).sort());
  for(const [key,sri] of Object.entries(manifest)){
    const expected='sha256-'+Buffer.from(state.digests[search+key+'.js'],'hex').toString('base64');
    assert.equal(sri,expected,'Unmatched search shard '+key);
  }
  const reportLinks=new Map();
  for(const a of directory.apps){
    const items=json('ai/'+a.index),rows=json('catalog/'+a.app+'.json');
    assert.equal(items.app,a.app);
    verifyScope(items);
    assert.equal(items.index_commit,info.index_commit);
    assert.equal(items.catalog,info.generation);
    assert.equal(items.versions.length,rows.length);
    const defaults=rows.filter(v=>v.default).map(v=>v.version);
    assert.deepEqual(defaults,items.default_version?[items.default_version]:[]);
    for(const [i,v] of rows.entries()){
      const id=key(v),item=items.versions[i],m=v.manifest,row=index.get(id);
      assert(!seen.has(id)&&row&&row.default===v.default&&v.app===a.app&&item.version===v.version,id);
      assert.equal(item.source_commit,v.raw.source.commit);
      assert.equal(item.command,v.command);
      assert.equal(item.reproduction,v.version+'/reproduce.md');
      const reports=reportsFor(v);
      assert.deepEqual(v.example_reports,reports,'Wrong Flow examples: '+id);
      assert.deepEqual(item.example_reports,aiReports(reports),'Wrong AI examples: '+id);
      if(reports){
        const links=new Set(reports.map(r=>r.url));
        reportLinks.set('ai/'+id+'/index.md',links);
        for(const u of links)assert(get('ai/'+id+'/index.md').includes(']('+u+')'),id);
      }
      // Require the shortcut on new builds, including rows without a descriptor.
      assert.equal(item.worksheet,'../../data/'+id+'/record.json','Missing or wrong worksheet: '+id);
      const record=json(new URL(item.worksheet,'https://pocket.invalid/ai/'+a.index).pathname.slice(1));
      assert.equal(record.schema,'hub-reproduction-worksheet/1');
      assert.equal(record.state,'blank');
      for(const k of ['preview','localOnly','index_commit','generator','input_sha256'])assert.equal(record.build[k],info[k]);
      assert.equal(record.build.catalog,info.generation);
      assert.equal(record.reference.app+'/'+record.reference.version,id);
      assert.equal(record.reference.repository,v.repository);
      assert.equal(record.reference.launcher,item.versioned_launcher);
      assert.equal(record.reference.source_commit,item.source_commit);
      assert.equal(record.reference.description.profile,item.profile??null);
      assert.equal(record.reference.description.revision,item.revision??null);
      assert.equal(record.reference.description.sha256,item.sha256??null);
      assert.equal(record.reference.description.status,item.status);
      const {acceptance,...fields}=record.local_only;
      assert(Object.hasOwn(fields,'objective')&&Object.hasOwn(acceptance,'target'));
      assert([...Object.values(fields),...Object.values(acceptance)].every(x=>x===null),id);
      seen.add(id);
      assert(v.help===!!m&&!!item.interface===v.help&&v.help===row.help,id);
      const binding=v.bindingStatus;
      if(expected)assert.equal(expected.packageStates.get(id)?.state,binding,id);
      assert.equal(row.bindingStatus,binding,id);
      assert.equal(item.binding,m?binding:null,id);
      assert.equal(record.reference.description.binding,item.binding,id);
      if(!m){
        assert(['missing','unknown','conflict'].includes(binding)&&item.status===binding,id);
        assert(!all.has('data/'+id+'/interface.cwl.gz')&&!all.has('ai/'+id+'/lookup.json'),id);
        continue;
      }
      assert.equal(m.binding,binding,id);
      assert.equal(m.binding,m.source==='catalog'?'catalog':'bundled',id);
      if(m.source==='catalog'){
        assert(info.generation&&m.review_sha256&&item.review,id);
        assert.equal(m.catalog_commit,info.generation,id);
        assert.equal(m.manifest_url,info.manifest_url,id);
        assert.equal(m.generation,info.generation,id);
        assert.equal(m.archive.path,m.interface_path.replace(/interface\.cwl$/,'interface.zip'));
      }else assert(!m.archive&&!m.catalog_commit&&!item.review,id);
      if(expected){
        const b=expected.index.packages[v.app].versions[v.version].interface;
        assert.equal(b.source,binding,id);
        assert.equal(b.revision,item.revision,id);
        const d=binding==='catalog'?b.members['interface.cwl']:b;
        assert.equal(d.bytes,m.bytes,id);assert.equal(d.sha256,item.sha256,id);
        if(binding==='catalog'){
          assert.deepEqual(m.archive,{path:b.path,sha256:b.sha256,bytes:b.bytes},id);
          assert.equal(m.review_sha256,b.members['review.json'].sha256,id);
        }
      }
      help++;assert.equal(m.profile,'help-v1');v1++;
      assert(['catalog','package'].includes(m.source)&&m.source===item.status,id);
      assert.equal(m.description_revision,item.revision);
      const base='data/'+id+'/';
      assert.deepEqual(json(base+'provenance.json'),m);
      assert.equal(m.source_commit,v.raw.source.commit,id);
      assert.equal(m.interface_sha256,item.sha256,id);
      const b=get(base+'interface.cwl.gz');
      assert.equal(sha(b),m.file_sha256,id);
      const raw=gunzipSync(b,{maxOutputLength:32*1024**2});
      assert.equal(raw.length,m.bytes,id);
      assert.equal(sha(raw),item.sha256,id);
      if(m.review_sha256)assert.equal(sha(get(base+'review.json')),m.review_sha256,id);
    }
  }
  assert.equal(seen.size,index.size);assert.equal(help,info.help);assert.equal(v1,info.v1);
  function resolveLink(p,url){
    let target=decodeURIComponent(url.pathname.slice(1));
    if(!target||target.endsWith('/'))target+='index.html';
    if(/^(en|zh)\/app\.html$/.test(target)&&url.search){
      const r=route(url);
      assert(index.has(key(r)),p+' → '+url);
    }
    assert(all.has(target),p+' → '+target);
    return target;
  }
  for(const p of all){
    const bytes=get(p);
    assert.equal(fs.lstatSync(join(site,p)).nlink,1,p);
    const digest=sha(bytes);
    assert.equal(digest,state.digests[p],'Corrupt output '+p);
    if(p!=='build-receipt.json')payload.push([p,digest]);
    total+=bytes.length;
    if(retainedPaths.has(p)){assert(info.retained);validateBlob(p,bytes);continue}
    if(p.endsWith('.html')){
      html++;
      const text=bytes.toString('utf8');
      if(/^([a-z]{2})\/app\.html$/.test(p)){
        assert(text.includes('content="noindex,follow"')&&!text.includes('rel="canonical"'),p);
      }else if(/^(en|zh)\//.test(p)){
        const url=canonical(p);
        assert.equal(text.includes('content="noindex,follow"'),info.localOnly,p);
        assert(text.includes('rel="canonical" href="'+url+'"'),p);
        assert(text.includes('property="og:url" content="'+url+'"'),p);
        const data=JSON.parse(text.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1]??'null');
        assert(data?.url===url&&data.description&&data.name,p);
        for(const [label,lang] of [['en','en'],['zh-CN','zh'],['x-default','en']]){
          const alt=lang+p.slice(2);
          assert(all.has(alt)&&text.includes('hreflang="'+label+'" href="'+canonical(alt)+'"'),p+' → '+alt);
        }
        assert(!urls.has(url),url);
        urls.add(url);
      }
      const markup=text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,x=>x.split('>')[0]+'>');
      for(const [,s] of markup.matchAll(/\b(?:href|src|data-css)="([^"]+)"/g)){
        const u=new URL(s.replaceAll('&amp;','&'),'https://pocket.invalid/'+p);
        if(u.origin==='https://pocket.invalid')resolveLink(p,u);
        else assert(['https:','mailto:','data:'].includes(u.protocol),p+' → '+s);
      }
    }
    if(!isAI(p))continue;
    aiBytes+=bytes.length;
    const s=new TextDecoder('utf-8',{fatal:true}).decode(bytes),edges=[];
    graph.set(p,edges);
    function link(raw){
      const url=new URL(raw,'https://pocket.invalid/'+p);
      if(url.origin==='https://github.com')return;
      if(reportLinks.get(p)?.has(raw))return;
      assert.equal(url.origin,'https://pocket.invalid');
      const target=resolveLink(p,url);
      assert(all.has(target),p+' → '+target);
      edges.push(target);links++;
    }
    if(p.endsWith('.json')){
      const o=JSON.parse(s);
      if(o.schema==='taffish-hub-lookup/1')verifyLookup(o,p,link,json);
      else if(o.apps)for(const a of o.apps)link(a.index);
      else for(const v of o.versions){link(v.guide);link(v.html);link(v.reproduction);if(v.interface)link(v.interface);verifyEdition(v,link)}
      continue;
    }
    assert(s.startsWith('# '),p);
    assert(bytes.length<=CAP,p);
    assert.doesNotMatch(s,/\/(?:Users|private\/tmp|var\/folders)\//,p);
    max=Math.max(max,bytes.length);
    md++;
    for(const line of s.split('\n')){
      if(line.startsWith('    '))continue;
      for(const [,href] of line.matchAll(/\]\(([^)]+)\)/g))link(href);
    }
  }
  assert.equal(aiBytes,info.ai.bytes);
  assert.equal(urls.size,info.discovery.urls);
  assert.deepEqual([...get('sitemap.xml').toString().matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]),[...urls].sort());
  for(const a of directory.apps)for(const lang of ['en','zh'])assert(urls.has(canonical(lang+'/apps/'+a.app+'/index.html')));
  assert.equal(graph.size,info.ai.files);
  const visit=new Set(['llms.txt']);
  for(const page of visit)for(const link of graph.get(page)??[])if(isAI(link))visit.add(link);
  for(const page of graph.keys())assert(visit.has(page),'Unreachable '+page);

  assert.equal(sha(JSON.stringify(payload)),info.payload_sha256);
  assert(total<1_000_000_000,'Site exceeds Pages budget');
  return {files:all.size,total,aiBytes,md,links,max,html,hash:info.payload_sha256};
}
