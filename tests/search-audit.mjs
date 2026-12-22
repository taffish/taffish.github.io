// Full release queries against the built asset bytes, independently of browser samples.
// Parse generated shards as JSON rather than executing them.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=s=>createHash('sha256').update(s).digest('hex');
const report={sites:[],passed:false};

async function audit(directory){
  const read=p=>readFileSync(join(root,directory,p),'utf8');
  const generation=sha(read('build-receipt.json'));
  const list=JSON.parse(read('versions.json')).versions;
  const window={addEventListener(){}},ctx={window,URL,atob,TextEncoder,document:{
    currentScript:{src:'https://local.invalid/assets/lookup.js'},
    querySelector:()=>null,createElement:()=>({remove(){}}),
    head:{append(script){
      const file=new URL(script.src).pathname;
      assert.match(file,/^\/assets\/search\/(meta|[pr]\d+|t[a-z]+)\.js$/);
      const key=file.split('/').at(-1).slice(0,-3);
      const raw=read(file).trimEnd(),prefix='globalThis.AtlasLookupData("'+key+'",';
      assert(raw.startsWith(prefix)&&raw.endsWith(');'));
      ctx.AtlasLookupData(key,JSON.parse(raw.slice(prefix.length,-2)));
      script.onload();
    }}
  }};
  for(const asset of ['search-rank','intent','directory-kit','lookup']){
    const path='assets/'+asset+'.js';
    const source=read(path);
    assert.equal(sha(source),sha(readFileSync(asset==='intent'?join(root,'runtime/intent.js'):join(root,'portal/static',path))));
    runInNewContext(source,ctx);
  }
  const {index,query}=window.directoryRanking;
  const names=Object.groupBy(list,x=>x.app);
  const cards=Object.entries(names).map(([app,versions])=>[app,
    index(app,versions.map(v=>v.version),{command:versions[0].command})]);
  const site={directory,generation,apps:cards.length,versions:list.length,queries:0};
  report.sites.push(site);
  const {load}=window.hubLookup,meta=await load('meta');
  const record=async id=>(await load('r'+Math.floor(id/meta.b)))[id%meta.b];
  for(const {app,version,command} of list){
    for(const raw of [app+' '+version,command+'-v'+version]){
      const q=query(raw);
      const hits=cards.flatMap(([name,score])=>{
        const hit=score(q);return hit?[name+'/'+hit.version]:[];
      });
      assert.deepEqual(hits,[app+'/'+version],raw);
      const {ids,selected}=await window.hubLookup.query(raw);
      assert.equal(selected.length,1,raw);
      const index=selected[0];
      assert.equal(meta.v[index][0],app,raw);
      assert.equal(meta.v[index][1],version,raw);
      assert.equal(ids[0],index,raw);
      assert.equal((await record(index))[0],'app');
      site.queries++;
    }
  }
  let id=meta.v.length;
  for(const [count,v] of meta.owners){
    for(let j=0;j<count;j++,id++){
      const row=await record(id);
      assert(row[6].every(w=>meta.v[w][0]===meta.v[v][0]),'Unrelated release in ownership table');
    }
  }
  site.guideRecords=id-meta.v.length;
  site.taskShards=meta.intents.length;
  site.facts=0;
  for(const key of meta.intents){
    const rows=await load('t'+key),seen=new Set();
    assert(rows.length);
    for(const [rid,editions,score,formats,from,to,attrs] of rows){
      assert(!seen.has(rid));seen.add(rid);
      const item=await record(rid);
      assert.equal(item[0],rid<meta.v.length?'app':'usage');
      assert.deepEqual(item[6],editions);
      assert(editions.every(i=>meta.v[i][0]===meta.v[editions[0]][0]));
      assert(Number.isInteger(score)&&score>0);
      assert(Array.isArray(formats)&&Array.isArray(attrs));
      if(from||to)assert(key==='convert'&&formats.includes(from)&&formats.includes(to));
      site.facts++;
    }
  }
  assert.equal(sha(read('build-receipt.json')),generation);
}
mkdirSync(join(root,'evidence'),{recursive:true});
try{
  for(const dir of ['dist-approved'])await audit(dir);
  report.passed=true;
}catch(e){report.failure=e.stack;throw e}
finally{
  writeFileSync(join(root,'evidence','search-audit-'+Date.now()+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(report);
}
