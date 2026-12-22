// Read the checked site as published bytes. No renderer imports, script
// execution, report downloads or writes to either build.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const source=name=>JSON.parse(readFileSync(new URL('../portal/'+name+'.json',import.meta.url)));
const facets=source('flow-facets'),reports=new Map(),origin='https://taffish.github.io';
for(const {targets,files} of source('flow-reports'))for(const {app,version,commit} of targets)
  reports.set(app+'/'+version,{commit,urls:files.map(f=>origin+'/'+f.path)});
const attr=(s,k)=>s.match(new RegExp('\\b'+k+'="([^"]*)"'))?.[1]?.replaceAll('&quot;','"').replaceAll('&amp;','&');
const recent=(a,b)=>Number(b.default)-Number(a.default)||(b.updated||'').localeCompare(a.updated||'')||
  a.version.localeCompare(b.version,'en');
const byApp=x=>x.app;
const byVersion=x=>x.version;

function audit(site){
  const read=p=>readFileSync(join(site,p),'utf8'),json=p=>JSON.parse(read(p));
  const receipt=json('build-receipt.json'),index=json('versions.json'),ai=json('ai/index.json');
  const dir=json('data/flow-directory.json');
  assert.equal(dir.schema,'hub-flow-directory/1');
  for(const item of [dir,index,ai])assert.equal(item.index_commit,receipt.index_commit,site);
  assert.match(read('llms.txt'),/\]\(data\/flow-directory\.json\)/);
  const versions=index.versions.filter(x=>x.kind==='flow'),apps=ai.apps.filter(x=>x.kind==='flow');
  const flows=dir.groups.flatMap(g=>g.flows);
  assert.deepEqual(flows.map(byApp).sort(),[...new Set(versions.map(byApp))].sort());
  assert.deepEqual(flows.map(byApp).sort(),apps.map(byApp).sort());
  assert.deepEqual(dir.groups.map(g=>g.id),[...new Set(facets.map(f=>f.area))]);
  const records=new Map();
  for(const group of dir.groups){
    const entries=facets.filter(f=>f.area===group.id).sort((a,b)=>a.order-b.order||a.app.localeCompare(b.app,'en'));
    assert.deepEqual(group.flows.map(byApp),entries.map(byApp),group.id);
    for(const [i,row] of group.flows.entries()){
      const {app}=row, f=entries[i], releases=versions.filter(x=>x.app===app).sort(recent), selected=releases[0];
      const catalog=json('catalog/'+app+'.json'),meta=apps.find(x=>x.app===app);
      assert.equal(row.directory,'../ai/'+app+'/index.json');
      const detail=json('ai/'+app+'/index.json');
      assert.equal(detail.app,app);
      assert.equal(detail.index_commit,receipt.index_commit,app);
      assert.deepEqual([row.versions,meta.version_count,catalog.length,detail.versions.length],
        Array(4).fill(releases.length),app);
      const current=selected.default?selected.version:null;
      assert.equal(detail.default_version,current,app);
      assert.equal(meta.default_version,current,app);
      assert.deepEqual([row.version,row.default,row.source_commit],[selected.version,selected.default,f.commit],app);
      assert.equal(row.version,f.version,app);
      assert.deepEqual([row.kind,row.inputs,row.outputs],[f.kind,f.inputs,f.outputs],app);
      const diagram=json('data/'+app+'/'+row.version+'/flow-map.json');
      assert.deepEqual([diagram.app,diagram.version,diagram.commit,diagram.title],[app,row.version,f.commit,row.title],app);
      const links=[];
      for(const v of releases){
        const id=app+'/'+v.version, c=catalog.find(x=>x.version===v.version);
        const ref=detail.versions.find(x=>x.version===v.version),report=reports.get(id);
        assert.deepEqual([c.app,c.kind,c.default,c.raw.source.commit],[app,'flow',v.default,ref.source_commit],id);
        assert.equal(ref.default,v.default,id);
        if(v===selected)assert.equal(ref.source_commit,row.source_commit,id);
        if(report)assert.equal(ref.source_commit,report.commit,id);
        for(const entry of [c,ref])assert.deepEqual((entry.example_reports??[]).map(r=>r.url),report?.urls??[],id);
        if(report)links.push(...report.urls.map(url=>({version:v.version,url})));
      }
      assert.deepEqual(row.report_versions,[...new Set(links.map(byVersion))],app);
      const dependencies=Object.entries(catalog.find(c=>c.version===selected.version).raw.dependencies??{}).map(([name,version])=>{
        const exact=index.versions.filter(v=>v.command===name&&v.version===version);
        return {name,version,app:exact.length===1?exact[0].app:null};
      });
      records.set(app,{releases,links,dependencies});
    }
  }
  for(const prefix of ['zh/','en/','']){
    const lang=prefix==='zh/'?'zh':'en',path=prefix+'flows/index.html',html=read(path);
    const location=(app,version)=>'/'+lang+'/apps/'+app+'/'+version+'/';
    const sections=[...html.matchAll(/<section class="fd-group"[^>]*data-area="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
    assert.deepEqual(sections.map(s=>s[1]),dir.groups.map(g=>g.id),path);
    const ld=JSON.parse(html.match(/application\/ld\+json">([^<]+)</)[1]).mainEntity;
    assert.equal(ld['@type'],'ItemList',path);
    assert.equal(ld.numberOfItems,flows.length,path);
    assert.deepEqual(ld.itemListElement,flows.map(({app,version},i)=>({
      '@type':'ListItem',position:i+1,name:app,url:origin+location(app,version)
    })),path);
    assert(html.includes('href="'+(prefix?'../../':'/')+'data/flow-directory.json"'),path);
    for(const [i,[,,body]] of sections.entries()){
      const articles=[...body.matchAll(/<article class="fd-row"([^>]*)>([\s\S]*?)<\/article>/g)];
      assert.deepEqual(articles.map(a=>attr(a[1],'data-app')),dir.groups[i].flows.map(byApp),path);
      for(const [j,[,attrs,content]] of articles.entries()){
        const row=dir.groups[i].flows[j],{app}=row,{releases,links}=records.get(app),label=path+': '+app;
        const deps=records.get(app).dependencies;
        const depHTML=content.match(/<strong>[^<]*<\/strong><ul>(.*?)<\/ul>/)?.[1]??'';
        assert.equal(depHTML,deps.map(d=>{
          const text='<code>'+d.name+' '+d.version+'</code>';
          return '<li>'+(d.app?'<a href="'+location(d.app,d.version)+'">'+text+'</a>':text)+'</li>';
        }).join(''),label+' dependencies');
        assert.equal(attr(attrs,'data-release'),row.version,label);
        assert.equal(attr(attrs,'data-kind'),row.kind,label);
        assert.deepEqual(JSON.parse(attr(attrs,'data-formats')),row.inputs,label);
        assert.equal(attr(attrs,'data-reports'),links.length?'1':'0',label);
        assert.equal(attr(content.match(/<h3><a [^>]+>/)[0],'href'),'/'+lang+'/app.html?'+new URLSearchParams({app,version:row.version}),label);
        const anchors=[...content.matchAll(/<a [^>]*data-v="[^"]+"[^>]*>/g)].map(m=>m[0]);
        assert.deepEqual(anchors.map(a=>[attr(a,'data-v'),attr(a,'href')]),releases.map(v=>[
          v.version,location(app,v.version)
        ]),label);
        for(const v of releases)assert(read(location(app,v.version).slice(1)+'index.html')
          .includes('taf install '+app+' '+v.version+'</code>'),label);
        const examples=[...content.matchAll(/<a [^>]*data-example-report="[^"]+"[^>]*>/g)].map(m=>m[0]);
        assert.deepEqual(examples.map(a=>attr(a,'href')),links.map(x=>x.url),label);
        examples.forEach((a,k)=>assert(attr(a,'aria-label').includes(app+' '+links[k].version+' · '),label));
      }
    }
  }
  console.log(site,{flows:flows.length,versions:versions.length,reportVersions:flows.flatMap(f=>f.report_versions).length,
    groups:dir.groups.length,pages:3,payload:receipt.payload_sha256});
  return dir;
}
assert.equal(process.argv[2],'dist-approved');
audit('dist-approved');
