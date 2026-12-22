// Reproject the accepted Index. No latest-by-sort, no inheritance of another
// version's guide, translated title, Flow diagram or task declaration.
import {createHash} from 'node:crypto';
import {notices} from './credits.mjs';
import {esc as e,localized} from './text.mjs';
import {flowInventory,flowDirectory} from './flow-directory.mjs';
import {directoryHead,directoryTools,icon,directoryNavigation} from './directory-kit.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const slug=s=>'t-'+hash(s).slice(0,16);
const key=v=>v.app+'/'+v.version;
const fmt=n=>n.toLocaleString('en-US');
const uniq=list=>[...new Set(list)];
const sorted=map=>[...map.keys()].sort();
const metric=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
const isFlow=v=>v.kind==='flow';
const kind=(v,t)=>isFlow(v)?t('流程','Flow'):t('工具','Tool');
const summary=(v,t)=>v.summary?`<p class="p-description" lang="en">${e(v.summary)}</p>`:`<p class="fg-none">${t('此版本未提供简介。','No summary for this version.')}</p>`;
const accepted=g=>g[0].default;
const defaultMark=t=>t('默认','Default');
const noDefault=t=>t('未指定','Not set');
const anchor=(v,prefix='../')=>`<a data-v="${v.version}" href="${prefix}${v.url}">`;

function browseRow(group,t,groups){
  const v=group[0],{app}=v;
  // Keep sources distinct. In particular a keyword is not a dependency, and
  // direct dependencies belong to the displayed release only.
  const text=JSON.stringify({
    command:v.command,
    tags:uniq(group.flatMap(x=>[...x.keywords,...x.categories])),
    summary:uniq(group.map(x=>x.summary)),
    other:uniq(group.flatMap(x=>[x.repository,x.command])),
    deps:v.dependencies
  });
  const tags=uniq(group.flatMap(x=>x.categories).filter(Boolean)).map(slug).join(' ');
  const count=group.filter(x=>x.help).length;
  const newest=group.map(x=>x.updated).filter(Boolean).sort().at(-1)??'';
  const datasets=`data-default="${accepted(group)?v.version:''}" data-date="${e(newest)}" data-topics="${tags}" data-help="${+!!count}" data-deps="${+group.some(x=>x.dependencies.length>0)}" data-image="${+group.some(x=>x.image)}"`;
  const info=metric(t('默认版本','Default'),accepted(group)?`<code>${v.version}</code>`:noDefault(t))+
    metric(t('有结构化帮助','Usage guides'),count+' / '+group.length);
  const nav=directoryNavigation(t,group,groups);
  const refs=group.map(x=>anchor(x)+'</a>').join('');
  return `<article class="p-app" id="app-${slug(app)}" data-app="${app}" data-kind="${e(v.kind)}" data-text="${e(text)}" ${datasets}><div class="fg-intro"><div class="p-app-name"><h2>${nav.name}</h2><span class="p-type">${isFlow(v)?t('工作流','Flow'):kind(v,t)}</span></div>${summary(v,t)}${nav.counts}</div><dl class="fg-app-metrics">${info}</dl><template data-version-links>${refs}</template></article>`;
}
function appDirectory({apps,tags,atlas,versions,usageCounts},t){
  const topicOptions=sorted(tags).map(tag=>`<option value="${e(tag)}" data-token="${slug(tag)}">${e(tag)}</option>`).join('');
  const count=atlas.coverage.apps_classified;
  const check=(key,label)=>'<label class="dk-check"><input type="checkbox" name="'+key+'">'+label+'</label>';
  const tools=directoryTools(t,{
    search:t('搜索应用','Search Apps'),placeholder:t('搜索任务、应用、版本、命令或关键词','Task, App, version, command or tag'),
    facet:t('应用类型','App type'),
    options:[['all',t('全部类型','All types')],['tool',t('工具','Tools')],['flow',t('工作流','Flows')]],
    filters:'<label class="dk-topic"><span class="dk-sr">'+t('检索标签','Filter by tag')+'</span>'+
      '<select name="topic"><option value="">'+t('全部标签','All tags')+'</option>'+topicOptions+'</select></label>'+
      check('help',t('有结构化帮助','Usage guide'))+check('deps',t('有依赖','Dependencies'))+
      check('container',t('有容器镜像','Has image')),
    actions:'<label class="dk-sort">'+icon('sort')+'<span class="dk-sr">'+t('排序','Sort')+'</span>'+
      '<select name="sort"><option value="relevance">'+t('默认排序','Default')+'</option>'+
      '<option value="name">'+t('按名称','By name')+'</option><option value="recent">'+
      t('最近发布','Newest first')+'</option></select></label>',
    status:'<span data-browse-status role="status" aria-live="polite"></span>'
  });
  const links='<nav class="dk-paths" aria-label="'+t('其他查找方式','Other ways to browse')+'">'+
    '<a href="directions/index.html">'+t('按研究方向浏览 '+count+' 个应用','Explore '+count+' Apps by research area')+'</a>'+
    '<a href="topics/index.html">'+t('标签目录','Tag directory')+'</a>'+
    '<a href="../tasks/index.html">'+t('按任务浏览','Browse tasks')+'</a>'+
    '<a href="../index.html#portal-search">'+t('全站搜索','Search the Hub')+'</a></nav>';
  return directoryHead(t,{count:apps.size,versions:versions.length})+tools+links+
    '<div class="p-app-list fg-repos" data-app-list>'+sorted(apps).map(name=>browseRow(apps.get(name),t,usageCounts.get(name))).join('')+'</div>'+
    '<p hidden data-empty>'+t('没有匹配的应用，请调整筛选条件。','No Apps match these filters.')+'</p>'+
    '<nav hidden data-pager class="p-pager" aria-label="'+t('应用分页','App pagination')+'">'+
    '<button type="button" data-prev>'+t('上一页','Previous')+'</button><output data-page></output>'+
    '<button type="button" data-next>'+t('下一页','Next')+'</button><label>'+t('每页','Per page')+
    '<select data-size><option>25</option><option>50</option><option>100</option></select></label></nav>';
}
function directory(ctx,lang,t){
  const {seed,save,flowData}=ctx;
  const browse=lang+'/browse/index.html';
  const browseHTML=seed(browse).replace('{{app-directory}}',()=>appDirectory(ctx,t));
  save(browse,browseHTML);
  const file=lang+'/flows/index.html',html=seed(file);
  const flowHTML=html.replace('{{flow-directory}}',()=>flowDirectory(flowData,lang,t,ctx.usageCounts));
  save(file,flowHTML);
}

function topicGuide(v,rows,t,lang){
  if(!v)return `<p class="disc-muted">${t('这些版本暂无结构化用法；安装和来源见版本页。','No guide for these versions. See version details for installation and sources.')}</p>`;
  const row=rows.get(key(v));
  const list=row?.commands.flatMap(c=>c.uses.map(u=>({s:u.s,href:`../../apps/${key(v)}/commands/${c.slug}/index.html?usage=${u.slug}#usage-${u.slug}`})))??[];
  const next=list.find(u=>u.s.level==='basic'&&u.s.kind!=='query')??list[0];
  const example=next?` — <a href="${next.href}">${e(localized(next.s,lang))}</a>`:'';
  return `<p class="disc-usage"><a href="../../apps/${key(v)}/help/index.html">${t('本版用法词典','Version guide')} · ${v.version}</a>${example}</p>`;
}

function topicPages({tags,seed,save,apps,dep,revisions},lang,t){
  const root=lang+'/browse/topics/';
  const old=seed(root+'index.html');
  const ids=new Map(sorted(tags).map(tag=>[slug(tag),tag]));
  const labels=new Map(Object.entries(JSON.parse(seed('data/tag-labels.json'))));
  const title=tag=>e(lang==='zh'?labels.get(tag)??tag:tag);
  const link=tag=>`<a href="${slug(tag)}.html">${title(tag)}</a>`;
  const letters=new Map();
  for(const [id,tag] of ids){
    const group=tags.get(tag),names=uniq(group.map(v=>v.app)).sort();
    const initial=tag[0].toUpperCase(),letter=/^[A-Z]$/.test(initial)?initial:'other';
    if(!letters.has(letter))letters.set(letter,[]);
    letters.get(letter).push(`<li>${link(tag)} <small>${names.length}</small></li>`);
    const path=root+id+'.html';
    const html=seed(root+'topic.html').replaceAll('topic.html',id+'.html')
      .replace(/<title>.*?<\/title>/,()=>`<title>${title(tag)} · TAFFISH Hub</title>`)
      .replace(/<h1>.*?<\/h1><p class="disc-intro">.*?<\/p>/s,()=>`<h1>${title(tag)}</h1><p class="disc-intro">${t('查看声明此标签的应用和版本。','Apps and versions declaring this tag.')}</p>`);
    const cards=names.map(name=>{
      const versions=apps.get(name).filter(v=>v.categories.includes(tag)),v=versions[0];
      const refs=versions.map(x=>`<a href="../../${x.url}">${x.version}</a>`).join(' · ');
      const guide=topicGuide(versions.find(x=>x.help),revisions,t,lang);
      return `<article class="disc-app" id="app-${slug(name)}"><h3><a href="../../${v.url}">${name}</a> <small>${kind(v,t)}</small></h3><p>${e(v.summary||name)}</p>${guide}<p class="disc-version-list">${t('带此标签的版本','Versions with this tag')}: ${refs}</p></article>`;
    }).join('');
    const dependencies=group.filter(v=>isFlow(v)&&v.dependencies.length).map(v=>{
      const deps=Object.entries(v.raw.dependencies??{}).map(([cmd,ver])=>{
        const dest=dep(cmd,ver),text=`<code>${e(cmd)}</code> <code>${e(ver)}</code>`;
        return dest?`<a href="../../${dest.url}">${text}</a>`:text;
      });
      return `<li><a href="../../${v.url}">${v.app} ${v.version}</a> → ${deps.join(', ')}</li>`;
    });
    const note=dependencies.length?t('这些依赖声明不表示执行顺序或数据流。','Declared dependencies do not imply execution order or data flow.'):t('这些版本未列出 Flow 依赖。','No Flow dependencies listed for these versions.');
    const list=dependencies.length?`<ul class="disc-flow-list">${dependencies.join('')}</ul>`:'';
    const joint=new Map();
    for(const v of group)for(const k of v.categories)if(k&&k!==tag)joint.set(k,(joint.get(k)||0)+1);
    const related=[...joint.keys()].sort((a,b)=>joint.get(b)-joint.get(a)).slice(0,6).map(link);
    const more=related.length?`<p>${t('常见共同标签','Related tags')}: ${related.join(' · ')}</p>`:'';
    const caption=t(`索引标签: <code>${e(tag)}</code> · ${names.length} 个应用 · ${group.length} 个相关版本`,`Index tag: <code>${e(tag)}</code> · ${names.length} Apps · ${group.length} matching versions`);
    save(path,html.replace(/<p class="disc-muted">.*?<\/p>/s,()=>`<p class="disc-muted">${caption}</p>`)
      .replace(/<div class="disc-apps">.*?<\/div><\/section>/s,()=>`<div class="disc-apps">${cards}</div></section>`)
      .replace(/(<section id="declared-flows"><h2>.*?<\/h2>).*?<\/main>/s,(_,a)=>a+`<p>${note}</p>${list}</section>${more}</div></main>`));
  }
  const keys=sorted(letters).sort((a,b)=>Number(a==='other')-Number(b==='other'));
  const char=k=>k==='other'?'#':k;
  const nav=keys.map(k=>`<a href="#letter-${k}">${char(k)}</a>`).join(' ');
  const sections=keys.map(k=>`<section class="disc-alpha"><h2 id="letter-${k}">${char(k)}</h2><ul class="disc-tags">${letters.get(k).join('')}</ul></section>`).join('');
  save(root+'index.html',old
    .replace(/<a href="(t-[\da-f]+)\.html">[^<]*<\/a>/g,(a,k)=>ids.has(k)?a:'')
    .replace(/<h2>[^<]*<\/h2>\s*<nav [^>]*data-topic-shortcuts[^>]*>\s*<\/nav>/,'')
    .replace(/(<nav class="disc-letters" aria-label="[^"]+">).*?<\/main>/s,(_,a)=>a+nav+'</nav>'+sections+'</div></main>'));
}

function areaCounts(html,atlas){
  return html.replace(/(<a data-direction="([^"]+)"[^>]*>.*?<small>)\d+/gs,(_,a,k)=>a+atlas.coverage.by_area[k]);
}

function directions({atlas,apps,byKey,seed,save,revisions,tags},lang,t){
  const root=lang+'/browse/directions/';
  const ids=new Set(sorted(tags).map(slug));
  const label=t('用法','usage'),plain=t('版本资料','version details');
  for(const area of atlas.areas){
    const file=root+area.id+'.html';
    const members=area.apps.flatMap(app=>apps.get(app));
    const scope=t(`${area.modules.length} 个模块 · ${area.apps.length} 个 App · ${members.length} 个版本`,`${area.modules.length} modules · ${area.apps.length} Apps · ${members.length} versions`);
    const render=name=>{
      const list=apps.get(name);
      const items=list.map(v=>`<li><a href="../../${v.url}">${v.version}</a> <small>${v.default?t('默认 · ','default · '):''}${v.help?label:plain}</small></li>`).join('');
      return `<li data-area-app="${name}"><strong><a href="../../${list[0].url}">${name}</a></strong><details><summary>${list.length} ${t('个版本',list.length===1?'version':'versions')}</summary><ul>${items}</ul></details></li>`;
    };
    const html=seed(file).replace(/(<div class="dm-scope"><span>)[^<]+/,(_,a)=>a+scope)
      .replace(/<ul class="dm-catalog">.*?<\/ul><\/section>/s,()=>`<ul class="dm-catalog">${area.apps.map(render).join('')}</ul></section>`)
      .replace(/\{\{module:([\w-]+)\}\}/g,(_,id)=>area.modules.find(x=>x.id===id).apps.map(name=>{
        const v=apps.get(name)[0];
        return `<a data-module-app="${name}" href="../../${v.url}">${name} <small>${v.version}</small></a>`;
      }).join(''))
      .replace(/(data-module="([^"]+)"><div class="dm-module-top"><h3>[^<]+<\/h3><span>)\d+/g,(_,a,k)=>a+area.modules.find(x=>x.id===k).apps.length)
      .replace(/\{\{usage:([^:]+):([^:]*):([^}]*)\}\}/g,(_,name,cmd,s)=>{
        // Only link editorial hints that still exist on the selected release.
        const v=apps.get(name)?.[0];
        if(!v?.help)return '';
        const u=revisions.get(key(v))?.commands.find(c=>c.slug===cmd)?.uses.find(u=>u.slug===s);
        if(!u)return '';
        const href='apps/'+key(v)+'/commands/'+cmd+'/index.html?usage='+s+'#usage-'+s;
        return `<li><a href="../../${href}">${e(localized(u.s,lang))}</a><small>${v.app} <code>${v.version}</code></small></li>`;
      })
      .replace(/<ul><\/ul>/g,`<p class="disc-muted">${t('当前版本未收录对应示例。','No matching example for the current version.')}</p>`)
      .replace(/<a href="\.\.\/topics\/(t-[a-f0-9]+)\.html">[^<]*<\/a>/g,(a,k)=>ids.has(k)?a:'');
    save(file,html);
  }
  const n=atlas.coverage.apps_classified;
  const desc=t(`按研究方向收录 ${n} 个 App。`,`${n} Apps classified.`);
  const missing=atlas.coverage.unassigned;
  const pending=missing.length?`<section id="unclassified"><h2>${t('待归类','Pending classification')}</h2><ul class="dm-catalog">${missing.map(name=>`<li><a href="../../${apps.get(name)[0].url}">${name}</a></li>`).join('')}</ul></section>`:'';
  save(root+'index.html',areaCounts(seed(root+'index.html'),atlas)
    .replace(/按研究方向收录 \d+ 个 App。|\d+ Apps classified\./,desc)
    .replace('</main>',()=>pending+'</main>'));
}

function diagnostics(index,ref,t){
  const counts=index.counts||{};
  const parse=value=>{
    const n=typeof value==='string'&&/^\d+$/.test(value.trim())?Number(value):value;
    return Number.isSafeInteger(n)&&n>=0?n:null;
  };
  const number=n=>parse(n)===null?'—':fmt(parse(n));
  const [total,current,history]=[counts.advisory_failed,counts.latest_advisory_failed,counts.historical_advisory_failed].map(parse);
  const split=current!==null&&history!==null&&total===current+history;
  const checks=[
    [t('必要检查失败','Required failures'),counts.failed],
    ...split?[[t('当前建议性检查失败','Current advisory failures'),current],
      [t('历史建议性检查失败','Historical advisory failures'),history]]:[],
    [t('建议性检查失败总计','Advisory failures, all releases'),total],
    [t('未收录记录','Rejected records'),counts.rejected],
    [t('索引警告','Index warnings'),counts.warnings]
  ].map(([label,n])=>`<li><span>${label}</span><strong>${number(n)}</strong></li>`).join('');
  const warnings=(index.warnings||[]).map(w=>'<li>'+e(typeof w==='string'?w:JSON.stringify(w))+'</li>').join('');
  const repos=Object.keys(index.repositories||{}).filter(n=>/^taffish\/[\w.-]+$/.test(n)).sort();
  const report=/^[a-f0-9]{40}$/.test(ref)?`<a href="https://github.com/taffish/taffish-index/blob/${ref}/index/reports/latest.json" target="_blank" rel="noopener noreferrer">${t('本次索引报告','Index report')} ↗</a>`:'';
  return `<section class="hub-health"><h2>${t('索引检查','Index checks')}</h2><p>${t('历史异常单列，不代表当前默认版本失败。','Historical failures do not indicate a failed default version.')} ${report}</p>
    <ul class="p-counts">${checks}</ul>${warnings?'<ul>'+warnings+'</ul>':''}
    <details><summary>${t('收录仓库','Repositories')} · ${repos.length}</summary><ul class="hub-repos">${repos.map(name=>'<li><a target="_blank" rel="noopener noreferrer" href="https://github.com/'+name+'">'+name+'</a></li>').join('')}</ul></details></section>`;
}
function statistics({atlas,apps,versions,flows,tags,seed,save,index,indexCommit,generation},lang,t){
  const count=versions.length,covered=versions.filter(x=>x.help).length;
  const defaults=versions.filter(v=>v.default),total=field=>versions.reduce((sum,v)=>sum+(v[field]??0),0);
  const values=[apps.size,count,covered,count-covered,[...apps.values()].filter(g=>g.some(v=>v.help)).length,
    defaults.filter(v=>v.help).length,flows.length,total('entries'),total('usages')];
  const metrics={apps:apps.size,versions:count,descriptions:covered,flows:flows.length,topics:tags.size,usages:total('usages')};
  const coverage=covered*100/Math.max(count,1);
  const hist=[0,0,0];
  for(const g of apps.values())hist[g.length===1?0:g.length<5?1:2]++;
  const date=e(index.generated_at||'—'),catalog=e(generation?.slice(0,10)||'—');
  const caption=t(`参数库快照 <code>${catalog}</code>`,`Interface snapshot <code>${catalog}</code>`);
  const path=lang+'/stats/index.html';
  let n=0;
  save(path,seed(path).replace(/<p>(?:索引时间|Index timestamp).*?<\/p>/s,()=>`<p>${t('索引时间','Index timestamp')} <code>${date}</code> · ${caption}</p>`)
    .replace(/共有 [\d,]+ 个应用指定了默认版。|[\d,]+ Apps have an Index-designated default version\./,()=>t(`共有 ${defaults.length} 个应用指定了默认版。`,`${defaults.length} Apps have an Index-designated default version.`))
    .replace(/<strong>[\d,]+<\/strong>/g,()=>`<strong>${fmt(values[n++])}</strong>`)
    .replace('</div></main>',()=>diagnostics(index,indexCommit,t)+'</div></main>'));
  {
    const prefix=lang+'/';
    const recent=versions.filter(v=>v.updated).slice(0,6).map(v=>`<li><div><a href="./${v.url}"><strong>${v.app}</strong> <code>${v.version}</code></a>${summary(v,t)}</div><time datetime="${e(v.updated)}">${e(v.updated.slice(0,10))}</time></li>`).join('');
    let i=0;
    const scope=atlas.coverage.apps_classified;
    const html=areaCounts(seed(prefix+'index.html'),atlas)
      .replace(/当前目录覆盖 \d+ 个 App。|\d+ indexed Apps are represented\./,()=>t(`当前目录覆盖 ${scope} 个 App。`,`${scope} indexed Apps are represented.`))
      .replace(/(<a data-metric="([^"]+)".*?<strong>)[\d,]+/gs,(_,a,k)=>a+fmt(metrics[k]))
      .replace(/(<div class="disc-meter"[^>]*><span style="width:)[\d.]+/,(_,a)=>a+coverage.toFixed(3))
      .replace(/<strong>[\d,]+<\/strong> \([\d.]+%\)<\/li><li>([^<]+)<strong>[\d,]+<\/strong>/,(_,a)=>`<strong>${fmt(covered)}</strong> (${coverage.toFixed(1)}%)</li><li>${a}<strong>${fmt(count-covered)}</strong>`)
      .replace(/<i style="width:[\d.]+%"><\/i><\/span><b>[\d,]+<\/b>/g,()=>`<i style="width:${(100*hist[i]/Math.max(1,...hist)).toFixed(2)}%"></i></span><b>${fmt(hist[i++])}</b>`)
      .replace(/<p>(?:索引日期|Index date).*?<\/p>/s,()=>`<p>${t('索引日期','Index date')} <time>${date.slice(0,10)}</time> · ${caption}</p>`)
      .replace(/<ul class="p-releases">.*?<\/ul>/s,()=>`<ul class="p-releases">${recent}</ul>`);
    save(prefix+'index.html',html);
  }
  return metrics;
}

export function buildBrowse(ctx){
  const {seed,save,index,versions,apps,rows,indexCommit}=ctx;
  const atlas=JSON.parse(seed('data/research-atlas.json'));
  atlas.index_commit=indexCommit??null;
  atlas.catalog_generation=ctx.generation??null;
  const src=index.interface_source;
  const manifest=src?'https://raw.githubusercontent.com/taffish/interface-catalog/'+src.commit+'/catalog.json':null;
  const classified=new Set();
  for(const a of atlas.areas){
    a.apps=a.apps.filter(name=>apps.has(name));
    for(const m of a.modules)m.apps=m.apps.filter(name=>apps.has(name));
    for(const name of a.apps)classified.add(name);
    atlas.coverage.by_area[a.id]=a.apps.length;
  }
  Object.assign(atlas.coverage,{apps_total:apps.size,versions:versions.length,apps_classified:classified.size,
    unassigned:sorted(apps).filter(name=>!classified.has(name)),stale:[]});
  save('data/research-atlas.json',JSON.stringify(atlas)+'\n');
  const flows=sorted(apps).map(k=>apps.get(k)).filter(g=>isFlow(g[0]));
  const flowData=flowInventory(flows,indexCommit,save,ctx.dep);
  const state={...ctx,flows,flowData,atlas,revisions:new Map((rows??[]).map(r=>[key(r),r])),generation:atlas.catalog_generation};
  const result={};
  for(const lang of ['en','zh']){
    const t=ctx.tFor(lang);
    directory(state,lang,t);topicPages(state,lang,t);directions(state,lang,t);
    result[lang]=statistics(state,lang,t);
    const page=lang+'/notices.html';
    save(page,seed(page).replace('{{notices}}',()=>notices(t,manifest,indexCommit)));
  }
  return result;
}
