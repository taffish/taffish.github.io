import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {root,safe} from '../common.mjs';
import {reportLinks} from '../runtime/live/report-links.mjs';
import {esc} from './text.mjs';
import {directoryHead,directoryTools,icon,directoryNavigation} from './directory-kit.mjs';

// Editorial facets describe the displayed release, not every version or
// every possible invocation. Tags can suggest a subject, never an I/O type.
const areas={
  rnaseq:['转录组 · RNA-seq','Transcriptomics · RNA-seq',['rna-seq','transcriptomics']],
  qc:['测序质控','Sequencing QC',['quality-control']],
  search:['序列检索','Sequence search',['sequence-search']],
  phylogeny:['系统发育','Phylogenetics',['phylogenetics','tree-inference']],
  singlecell:['单细胞','Single cell',['single-cell','scrna-seq']],
  chromatin:['三维基因组','3D genomics',['hi-c','3d-genomics']],
  genomics:['基因组','Genomics',['genomics']],
  other:['其他工作流','Other workflows',[]]
};
const kinds={complete:['主流程','Main workflow'],module:['子流程','Subworkflow'],
  standalone:['独立流程','Standalone'],support:['辅助流程','Supporting'],unknown:['未分类','Unclassified']};
const own=(obj,k)=>Object.hasOwn(obj,k);
const key=v=>v.app+'/'+v.version;
const bilingual=x=>['zh','en'].every(k=>typeof x?.[k]==='string'&&x[k].trim()&&x[k].length<200);
const labels=x=>({zh:x[0],en:x[1]});
const tag=v=>'app-t-'+createHash('sha256').update(v.app).digest('hex').slice(0,16);

export function indexFacets(entries){
  const map=new Map();
  for(const x of entries){
    const id=safe(x.app)+'/'+safe(x.version);
    assert(!map.has(id)&&/^[a-f0-9]{40}$/.test(x.commit),'Invalid Flow facet identity: '+id);
    assert(own(areas,x.area)&&own(kinds,x.kind)&&Number.isSafeInteger(x.order)&&x.order>=0,'Invalid grouping: '+id);
    assert(Array.isArray(x.inputs)&&x.inputs.every(i=>typeof i==='string'&&i.trim()&&i.length<50)&&
      new Set(x.inputs).size===x.inputs.length&&bilingual(x.outputs),'Invalid Flow summary: '+id);
    map.set(id,x);
  }
  return map;
}
const facets=indexFacets(JSON.parse(readFileSync(new URL('./flow-facets.json',import.meta.url))));
export function describe(v,registry=facets){
  const id=key(v),f=registry.get(id);
  const area=f?.area??Object.keys(areas).find(k=>areas[k][2].some(a=>v.categories?.includes(a)))??'other';
  if(f)assert(v.kind==='flow'&&v.raw.source?.commit===f.commit&&v.repository==='https://github.com/taffish/'+v.app,
    'Mismatched directory source: '+id);
  let title;
  if(v.flow_map_url){
    const map=JSON.parse(readFileSync(join(root,'maps',safe(v.app),safe(v.version),'flow-map.json')));
    assert(map.app===v.app&&map.version===v.version&&map.commit===v.raw.source.commit&&bilingual(map.title),id);
    title=map.title;
  }
  return {group:area,kind:f?.kind??'unknown',order:f?.order??9999,title,
    inputs:f?.inputs??[],outputs:f?.outputs,source_commit:v.raw.source?.commit};
}

export function flowInventory(flows,indexCommit,save,resolve=()=>undefined){
  const items=flows.map(versions=>{
    const v=versions[0],d=describe(v);
    const deps=Object.entries(v.raw.dependencies??{}).map(([command,version])=>({
      command,version,target:resolve(command,version)
    }));
    return {v,versions,d,deps};
  }).sort((a,b)=>a.d.order-b.d.order||a.v.app.localeCompare(b.v.app,'en'));
  const groups=Object.keys(areas).map(id=>({id,name:labels(areas[id]),items:items.filter(x=>x.d.group===id)}))
    .filter(g=>g.items.length);
  const formats=[...new Set(items.flatMap(x=>x.d.inputs))].sort();
  const roles=Object.keys(kinds).filter(k=>items.some(x=>x.d.kind===k));
  save('data/flow-directory.json',JSON.stringify({
    schema:'hub-flow-directory/1',index_commit:indexCommit,
    scope:'Discovery only. Input formats are selected examples, not requirements or a complete list. Check the exact release in the App directory.',
    groups:groups.map(({id,name,items})=>({id,name,flows:items.map(({v,versions,d})=>({
      app:v.app,version:v.version,default:v.default,source_commit:d.source_commit,
      kind:d.kind,title:d.title??{en:v.summary},inputs:d.inputs,outputs:d.outputs,
      versions:versions.length,report_versions:versions.filter(x=>x.example_reports?.length).map(x=>x.version),
      directory:'../ai/'+v.app+'/index.json'
    }))}))
  })+'\n');
  return {groups,formats,roles,count:items.length,versions:flows.reduce((n,g)=>n+g.length,0)};
}

function samples(v,reports,t){
  if(!reports.length)return '';
  const count=reports.reduce((n,x)=>n+x.example_reports.length,0);
  // Keep the exact report version in the expanded list, especially for
  // historical reports. A single current document needs no intermediate step.
  if(count===1&&reports[0]===v)return reportLinks(v,t);
  const summary=t('示例报告（'+count+'）','Example reports ('+count+')');
  const doc=icon('file');
  return '<details class="fd-samples" open><summary>'+doc+summary+'</summary>'+
    '<div class="fd-docs">'+reports.map(x=>reportLinks(x,t,true)).join('')+'</div></details>';
}

function row({v,versions,d,deps},lang,t,groups){
  const nav=directoryNavigation(t,versions,groups),reports=versions.filter(x=>x.example_reports?.length);
  const landing=x=>'/'+lang+'/apps/'+x.app+'/'+x.version+'/';
  const versionLinks=versions.map(x=>'<li><a data-v="'+x.version+'" href="'+landing(x)+'"><code>'+x.version+'</code></a>'+
    (x.default?' <small>'+t('默认','Default')+'</small>':'')+'</li>').join('');
  const search=JSON.stringify({
    command:v.command,
    task:[...d.inputs,...Object.values(d.title??{}),...Object.values(d.outputs??{})],
    tags:[...(v.categories??[]),...(v.keywords??[]),...areas[d.group].slice(0,2),...kinds[d.kind]],
    summary:[v.summary],deps:deps.map(x=>x.command),
    reports:reports.flatMap(x=>x.example_reports.flatMap(r=>[r.zh,r.en]))
  });
  const display=v.default?'<span class="dk-sr">'+t('默认版本','Default version')+' </span><code>'+v.version+'</code>':
    '<span>'+t('默认版本 未指定','Default version Not set')+'</span> '+t('展示版本','Showing')+' <code>'+v.version+'</code>';
  const purpose=d.title?.[lang]??v.summary;
  const dependencies=deps.map(({command,version,target})=>{
    const text='<code>'+esc(command)+' '+esc(version)+'</code>';
    return '<li>'+(target?'<a href="'+landing(target)+'">'+text+'</a>':text)+'</li>';
  }).join('');
  const releases=t(versions.length+' 个版本',versions.length+(versions.length===1?' version':' versions'));
  const expands=releases+(deps.length?t(' · '+deps.length+' 项依赖',' · '+deps.length+(deps.length===1?' dependency':' dependencies')):'');
  const io=d.inputs.length||d.outputs?'<p class="fd-io">'+
    (d.inputs.length?'<span title="'+t('主要输入格式，不代表全部必需','Key input formats, not all required')+'">'+
      d.inputs.map(esc).join(t('、',', '))+'</span>':'')+
    (d.outputs?(d.inputs.length?' <span aria-hidden="true">→</span>&nbsp;<span class="dk-sr">'+t('产物：','Output: ')+'</span>':
      t('产物：','Output: '))+esc(d.outputs[lang]):'')+'</p>':'';
  return '<article class="fd-row" id="'+tag(v)+'" data-app="'+v.app+'" data-release="'+v.version+'" data-kind="'+d.kind+
    '" data-formats="'+esc(JSON.stringify(d.inputs))+'" data-reports="'+Number(!!reports.length)+'" data-text="'+esc(search)+'">'+
    '<div class="fd-name"><div class="fd-heading"><h3>'+nav.name+'</h3>'+
    '<span class="fd-kind" data-kind="'+d.kind+'">'+t(...kinds[d.kind])+'</span></div>'+
    (purpose&&purpose!==v.app?'<p class="fd-task"'+(d.title?'':' lang="en"')+'>'+esc(purpose)+'</p>':'')+
    io+nav.counts+'</div>'+
    '<div class="fd-package"'+(v.default&&v.version.length<=18?'':' data-inline')+'><details class="fd-versions"><summary title="'+expands+'">'+display+
    '<span class="dk-sr"> · '+expands+'</span></summary><div class="fd-release-list">'+
    '<span class="fd-label">'+t('版本列表','Versions')+'</span><ul>'+versionLinks+'</ul>'+
    (dependencies?'<strong>'+v.version+t(' 的直接依赖',' direct dependencies')+'</strong><ul>'+dependencies+'</ul>':'')+
    '</div></details>'+samples(v,reports,t)+'</div></article>';
}

export function flowDirectory(data,lang,t,usageCounts=new Map()){
  const {groups,roles,formats,count,versions}=data;
  const select=(key,label,opts)=>'<label class="fd-select-'+key+'"><span class="dk-sr">'+label+'</span><select name="'+key+'"><option value="">'+label+'</option>'+
    opts.map(([id,label])=>'<option value="'+esc(id)+'">'+esc(label)+'</option>').join('')+'</select></label>';
  const button=(id,label)=>'<button type="button" data-view="'+id+'" aria-pressed="'+(id==='groups')+'">'+icon(id)+label+'</button>';
  const directions=groups.map(g=>[g.id,g.name[lang].split(' · ')[0]]);
  const section=({id,items,name})=>{
    const list='fd-'+id;
    return '<section class="fd-group" data-area="'+id+'" aria-labelledby="'+list+'-title">'+
      '<h2 id="'+list+'-title">'+esc(name[lang])+' <span data-count>'+items.length+'</span></h2>'+
      '<div class="fd-items" id="'+list+'">'+items.map(r=>row(r,lang,t,usageCounts.get(r.v.app))).join('')+'</div>'+
      (items.length>3?'<button type="button" data-expand aria-controls="'+list+'" aria-expanded="false" hidden></button>':'')+'</section>';
  };
  const tools=directoryTools(t,{flows:true,search:t('搜索工作流','Search workflows'),
    placeholder:t('搜索工作流、任务或工具','Workflow, task or tool'),
    filters:select('kind',t('全部类型','All types'),roles.map(k=>[k,t(...kinds[k])]))+
      select('format',t('输入格式','Input format'),formats.map(f=>[f,f]))+
      '<label class="dk-check"><input type="checkbox" name="reports">'+t('有示例报告','Has example reports')+'</label>',
    facet:t('研究方向','Research area'),options:[['',t('全部方向','All areas')],...directions],
    actions:'<div class="fd-toggle" hidden role="group" aria-label="'+t('浏览方式','View mode')+'">'+
      button('groups',t('分组','Groups'))+button('all',t('列表','List'))+'</div>',
    status:'<span role="status" data-result></span>'
  });
  return '<div class="fd-browser dk" data-flow-browser lang="'+(lang==='zh'?'zh-CN':'en')+'">'+
    directoryHead(t,{flows:true,count,versions})+tools+
    '<div id="flow-guides" class="fd-list">'+groups.map(section).join('')+'<div class="fd-flat" hidden></div></div>'+
    '<p hidden data-flow-empty>'+t('没有匹配的工作流，请调整筛选条件。','No workflows match these filters.')+'</p>'+
    '<nav data-flow-pager hidden aria-label="'+t('工作流分页','Workflow pages')+'"><button type="button" data-prev>'+t('上一页','Previous')+'</button>'+
    '<span data-page></span><button type="button" data-next>'+t('下一页','Next')+'</button></nav>'+
    '<p class="fd-note">'+t('格式与产物仅列代表用途，具体要求请查看对应版本。','Formats and outputs are examples. Check the selected release for requirements.')+
    ' · <a href="../../data/flow-directory.json">'+t('工作流目录','Workflow directory')+' · JSON</a></p></div>';
}
