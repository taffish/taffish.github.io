// Audit the rendered links independently from the builder, including missing
// descriptions and older releases. Never download a report during a build.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {realpathSync} from 'node:fs';
const groups=JSON.parse(readFileSync(new URL('../portal/flow-reports.json',import.meta.url)));
const expected=new Map();
for(const group of groups)for(const owner of group.targets)
  expected.set(owner.app+'/'+owner.version,{owner,files:group.files});
const targets=html=>[...html.matchAll(/<a data-example-report="([^"]+)" href="([^"]+)" target="_blank" rel="noopener noreferrer"/g)].map(m=>m[2]);
const geo=html=>JSON.parse(html.match(/application\/ld\+json">([^<]+)</)[1]);
const summaries=[];
const url=f=>'https://taffish.github.io/'+f.path;
for(const name of process.argv.slice(2)){
  assert(['.work/github/current/site','dist-approved'].includes(name));
  const base=realpathSync(name),read=p=>readFileSync(join(base,p)),json=p=>JSON.parse(read(p)),text=p=>read(p).toString('utf8');
  const mod=file=>import(pathToFileURL(join(base,'assets/live/'+file+'.mjs')));
  const {render}=await mod('render'),{createSource}=await mod('source');
  const source=createSource(read),receipt=text('build-receipt.json');
  const seen=new Set(),all=[],stats={name,versions:0,tagged:0,associations:0,urls:0};
  for(const {app} of json('ai/index.json').apps){
    const catalog=await source.getApp(app);
    for(const item of json('ai/'+app+'/index.json').versions){
      const version=item.version,id=app+'/'+version,row=expected.get(id),files=row?.files??[];
      const v=catalog.find(x=>x.version===version),urls=files.map(url);
      stats.versions++;
      if(row){
        stats.tagged++; stats.associations+=urls.length;
        assert.equal(item.source_commit,row.owner.commit);
        assert.equal(v.kind,'flow');
        assert.deepEqual(item.example_reports,files.map(({en,kind,bytes},i)=>({
          url:urls[i],kind,role:row.owner.role,bytes,title:en
        })));
        for(const u of urls){seen.add(u);all.push(u)}
      }else assert(!item.example_reports&&!v.example_reports,id);
      const guide=text('ai/'+app+'/'+item.guide);
      assert.deepEqual([...guide.matchAll(/\]\((https:\/\/taffish\.github\.io\/[^)]+\.html)\)/g)].map(x=>x[1]),urls,id);
      for(const lang of ['zh','en']){
        const landing=text(lang+'/apps/'+id+'/index.html');
        assert.deepEqual(targets(landing),urls,id);
        const meta=geo(landing);
        assert.deepEqual((meta.mentions??[]).map(x=>[x.name,x.url]),files.map(f=>[f[lang],url(f)]),id);
        for(const doc of meta.mentions??[]){
          assert.equal(doc['@type'],'Report');
          assert.equal(doc.mentions.length,1);
          assert.equal(doc.mentions[0].name,app);assert.equal(doc.mentions[0].softwareVersion,version);
        }
        if(v.kind==='flow'){
          const part='index.html',path='/'+lang+'/apps/'+id+'/'+part;
          const page=await render(source,{app,version,lang,part,base:path});
          assert.deepEqual(targets(page.body),urls,id);
        }
      }
    }
  }
  assert.equal(stats.versions,JSON.parse(receipt).versions);
  for(const prefix of ['zh/','en/','']){
    const list=text(prefix+'flows/index.html');
    assert.deepEqual(targets(list).sort(),[...all].sort());
    assert.deepEqual((geo(list).mentions??[]).map(d=>d.url).sort(),[...seen].sort());
    for(const [,app,body] of list.matchAll(/<article class="fd-row"[^>]*data-app="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)){
      const wanted=json('ai/'+app+'/index.json').versions.flatMap(x=>x.example_reports?.map(r=>r.url)??[]);
      assert.deepEqual(targets(body),wanted,app);
    }
  }
  stats.urls=seen.size;
  assert.equal(text('build-receipt.json'),receipt);
  summaries.push({...stats,payload:JSON.parse(receipt).payload_sha256});
}
assert(summaries.length);
mkdirSync('evidence',{recursive:true});
writeFileSync('evidence/reports-'+Date.now()+'.json',JSON.stringify(summaries,null,2),{flag:'wx'});
console.log(summaries);
