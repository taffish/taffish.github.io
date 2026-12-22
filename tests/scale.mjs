// Build a complete, disposable site. Simulated identities never enter dist-approved.
// Release counts, kinds, vocabulary, version distribution and interface shapes
// come only from the currently served, verified inputs. This is a load test.
import assert from 'node:assert/strict';
import {readFileSync,realpathSync,mkdirSync,mkdtempSync,writeFileSync,rmSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {gunzipSync} from 'node:zlib';
import {root,sha,files} from '../common.mjs';
import {mock,bindCatalog,descriptor,json} from './fixtures.mjs';
import {publishLocal} from '../pipeline.mjs';
import {retained} from '../portal/retained.mjs';

const started=Date.now(),site=realpathSync(join(root,'dist-approved'));
const load=p=>JSON.parse(readFileSync(join(site,p))),receipt=load('build-receipt.json');
const versions=load('versions.json').versions;
const templates=versions.filter(x=>x.help).map(v=>{
  const id=v.app+'/'+v.version,base='data/'+id+'/';
  const raw=gunzipSync(readFileSync(join(site,base+'interface.cwl.gz')));
  assert.equal(sha(raw),load(base+'provenance.json').interface_sha256);
  return {command:v.command,body:raw.toString(),binding:v.bindingStatus,revision:v.revision};
});
assert(templates.length&&receipt.localOnly);
const aliases=new Map([...new Set(versions.map(v=>v.app))].map((a,i)=>[a,'sim-'+String(i).padStart(4,'0')]));
const workspace=mkdtempSync(join(tmpdir(),'hub-simulated-'));
const stamp=Date.now(),log={fixture:true,source:receipt.payload_sha256,pool:templates.length,appCount:aliases.size,
  rows:versions.length,rawBytes:0,stages:{},completed:false};
function mark(stage){
  const {rss,heapUsed}=process.memoryUsage();
  log.stages[stage]={ms:Date.now()-started,rss,heapUsed};
  console.log(stage,log.stages[stage]);
}
function input(){
  const f=mock([]);let n=0;
  for(const [original,app] of aliases){
    const command={name:'taf-'+app},repository_url='https://github.com/taffish/'+app;
    const pkg=f.index.packages[app]={name:app,repository_url,command,versions:{},latest:null};
    for(const v of load('catalog/'+original+'.json')){
      const version=v.version,id=app+'/'+version,commit=sha(id).slice(0,40);
      if(v.default)pkg.latest=version;
      const dependencies=Object.fromEntries(Object.entries(v.raw.dependencies??{}).map(([k,pin])=>{
        const alias=aliases.get(k.replace(/^taf-/,''));return [alias??k,pin];
      }));
      const row=pkg.versions[version]={...v.raw,dependencies,name:app,version_id:version,command,repository_url,
        source:{...v.raw.source,repository:'taffish/'+app,commit},kind:v.kind,published_at:v.updated,
        meta:{categories:v.categories,keywords:v.keywords,summary:'Load fixture '+id+' · '+v.summary}};
      const t=templates[n++%templates.length];
      const identity={repository:repository_url,command:command.name,appName:app,version};
      const bytes=Buffer.from(t.body.replace(/"taffish:app"\s*:\s*\{[^}]*\}/,'"taffish:app":'+JSON.stringify(identity))
        .replaceAll(JSON.stringify(t.command),JSON.stringify(command.name)));
      log.rawBytes+=bytes.length;
      if(t.binding==='catalog')bindCatalog(row,bytes,t.revision,f.manifest,f.assets);
      else{
        row.interface={source:'bundled',revision:t.revision,...descriptor(bytes,'docs/interface.cwl')};
        f.assets.set(commit,bytes);
      }
    }
  }
  f.index.counts={packages:aliases.size,versions:n};
  f.index.interface_source.manifest=descriptor(json(f.manifest),'catalog.json');
  mark('syntheticIndex');
  return f.run();
}

try{
  const data=await input();
  mark('verified');
  data.retained=retained(join(root,'public'));
  const built=await publishLocal(data,{mode:'approved',workspace});
  assert.equal(built.receipt.help,versions.length);
  assert.equal(built.receipt.coverage.all_released_v1,true);
  log.transport=data.stats;
  log.checked=built.check;log.ai=built.receipt.ai;
  mark('site');
  log.sizes={};
  for(const p of files(built.site)){
    const group=p.startsWith('assets/search/')?'search':p.startsWith('ai/')?'ai':p.split('/')[0];
    const size=statSync(join(built.site,p)).size;
    const entry=log.sizes[group]??={files:0,bytes:0,largest:0};
    entry.files++;entry.bytes+=size;entry.largest=Math.max(size,entry.largest);
  }
  log.peakRSS=process.resourceUsage().maxRSS*1024;
  assert.equal(realpathSync(join(root,'dist-approved')),site);
  log.completed=true;
  console.log(log.checked,log.ai,log.peakRSS);
}catch(e){log.error=e.stack?.slice(0,650);throw e}
finally{
  const path=join(root,'evidence','scale-'+stamp+'.json');
  mkdirSync(join(root,'evidence'),{recursive:true});
  writeFileSync(path,JSON.stringify(log,null,2)+'\n',{flag:'wx'});
  console.log(path);
  rmSync(workspace,{recursive:true});
}
