// All three directories use this frame. Only the owning page knows what a filter or
// a version means. All editorial strings are supplied by the bilingual builder.
import {esc} from './text.mjs';

// The release selector and the usage index deliberately cover different sets.
// Keep the identity chosen by the Index even if only an older release has uses.
export function directoryNavigation(t,versions,groups=0){
  const v=versions[0],app=esc(v.app),base=t('/zh/','/en/'),total=versions.length;
  const name='<a data-app-link href="'+base+'apps/'+app+'/'+esc(v.version)+'/index.html">'+app+'</a>';
  const link=(key,n,path,label)=>'<a data-'+key+'-link="'+n+'" href="'+base+path+
    '" aria-label="'+app+' · '+label+'">'+label+'</a>';
  const uses=groups?link('uses',groups,'tasks/by-app/'+app+'/index.html',
    groups.toLocaleString('en-US')+t(' 组用法',groups===1?' usage group':' usage groups')):
    '<span>'+t('暂无用法','No usage entries')+'</span>';
  const list=link('versions',total,'apps/'+app+'/',total+t(' 个版本',total===1?' version':' versions'));
  return {name,counts:'<div class="dk-counts">'+uses+list+'</div>'};
}

const paths={
  search:'M20 20l-4.5-4.5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0',
  filters:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  groups:'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z',
  all:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  file:'M14 3H5v18h14V8zM14 3v5h5M9 12h6M9 16h5',
  sort:'M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4'
};
export function icon(name){
  return '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+paths[name]+'"/></svg>';
}

export function directoryHead(t,{flows=false,count,versions,kicker,title,description,metrics}){
  const label=flows?t('工作流','Workflows'):t('应用目录','Browse Apps');
  const intro=flows?t('按研究方向查看输入、产物和示例报告。','Browse workflows by field and see inputs, outputs and reports.'):
    t('按版本查看工具和工作流的安装与用法。','Find tools and workflows, then check setup and usage by version.');
  const metric=(n,caption)=>'<div><dt>'+caption+'</dt><dd>'+n.toLocaleString('en-US')+'</dd></div>';
  const totals=metrics??[[count,flows?t('工作流','Workflows'):t('应用','Apps')],[versions,t('版本','Versions')]];
  return '<header class="dk-head"><div><p class="p-kicker">'+esc(kicker??(flows?'WORKFLOWS':'BROWSE'))+'</p>'+
    '<h1>'+esc(title??label)+'</h1><p class="p-sub">'+esc(description??intro)+'</p></div><dl class="dk-totals">'+
    totals.map(([n,c])=>metric(n,esc(c))).join('')+'</dl></header>';
}

// Text and values supplied at runtime must be escaped before reaching a slot.
// One native select is the state for the desktop choices and the mobile menu.
export function directoryTools(t,{flows=false,search,placeholder,filters,facet,options,actions,status,
  id=flows?'fd-panel':'app-panel',key=flows?'area':'kind',firstLabel=t('全部','All')}){
  const choices=options.map(([value,label],i)=>'<button type="button" data-'+key+'-choice="'+esc(value)+
    '" aria-pressed="'+(i===0)+'">'+esc(i===0?firstLabel:label)+'</button>').join('');
  const select=options.map(([value,label])=>'<option value="'+esc(value)+'">'+esc(label)+'</option>').join('');
  return '<form class="dk-tools" role="search" '+(flows?'data-flow-filters':'data-filters')+' hidden autocomplete="off">'+
    '<div class="dk-box"><div class="dk-line"><label class="dk-search">'+icon('search')+
    '<input type="search" name="q" aria-label="'+esc(search)+'" placeholder="'+esc(placeholder)+'"></label>'+
    '<button type="button" data-filter-toggle aria-controls="'+id+'" aria-expanded="false">'+
    icon('filters')+t('筛选','Filters')+'<span data-filter-count hidden></span></button></div>'+
    '<div class="dk-panel" id="'+id+'" data-filter-panel hidden>'+filters+
    '<button type="reset">'+t('重置','Reset')+'</button></div></div>'+
    '<div class="dk-bar">'+(options.length?'<div class="dk-choices" role="group" aria-label="'+facet+'">'+choices+'</div>'+
    '<label class="dk-pick"><span class="dk-sr">'+facet+'</span><select name="'+key+'">'+select+'</select></label>':'')+
    actions+'</div><div class="dk-active" hidden>'+status+
    '<button type="button" data-reset>'+t('清除筛选','Clear filters')+'</button></div></form>';
}
