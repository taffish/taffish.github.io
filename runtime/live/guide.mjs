// Both surfaces present the exact same, version-local set. Search the complete
// set before paging. A "start" selection is a shortcut, never a search scope.
import {picks} from './picks.mjs';
import {reference,diagnostic} from './use-role.mjs';
import {esc as e,code} from '../v1/shared.mjs';

export const pageSize=12,smallLimit=10;
const pickKey=(command,usage)=>command+'/'+usage;
export const role=(s,p)=>reference(s,p)?'reference':s.kind;
export function guide(x,t,{build,spec,spell,short,sceneURL,commandURL}){
  const pick=new Map(picks(x).map(({c,u},i)=>[pickKey(c.slug,u.slug),i]));
  const names=new Map([
    ['start',t('推荐入门','Start here')],['all',t('全部用法','All uses')],
    ['analysis',t('分析处理','Analyze')],['generation',t('生成资源','Generate')],
    ['query',t('查询信息','Look up')],['preview',t('预览','Preview')],
    ['interactive',t('交互使用','Interactive')],['service',t('服务','Service')],
    ['navigation',t('导航','Navigation')],['reference',t('帮助与版本','Help & version')]
  ]);
  const counts=new Map(),commands=[],items=[];
  for(const c of x.commands){
    if(!c.uses.length)continue;
    const {title,attr,badge}=spec(c,t),url=commandURL(c);
    commands.push('<option value="'+c.slug+'" data-label="'+e(title)+'" '+attr+'>'+e(title)+' ('+c.uses.length+')</option>');
    const fields=new Map(c.fields.map(f=>[f.i.id,spell(f.i)]));
    for(const u of c.uses){
      const {s}=u,k=role(s,c.p),key=pickKey(c.slug,u.slug),word=s.label||s.key;
      const tokens=s.inputs.map(r=>fields.get(r.input)).filter(Boolean).join(' ');
      const words=[s.key,word,s.doc,...u.hints.terms,tokens].join(' ');
      counts.set(k,1+(counts.get(k)||0));
      if(!names.has(k))names.set(k,k);
      const action=build?t('查看说明','Read guide'):t('生成命令','Build command');
      items.push('<li class="ug-row" hidden data-use-id="'+key+'" data-command="'+c.slug+'" data-category="'+e(k)+'" data-pick="'+(pick.get(key)??-1)+'" '+
        'data-ref-head="'+e(word+' '+s.key)+'" data-ref-row="'+e(words)+'" data-short="'+short(tokens)+'" data-ref-signals="'+e(JSON.stringify(u.facts))+'">'+
        '<a class="ug-primary" href="'+url+sceneURL(u,build)+'"><span><span lang="en">'+e(word)+'</span>'+(build?' <b class="ug-try">'+t('试填参数','Fill form')+' →</b>':'')+'</span><small>'+code(title)+' · '+e(badge)+(diagnostic(s)?' · '+t('诊断示例','Diagnostic example'):s.level==='additional'?' · '+t('进阶','Advanced'):'')+'</small></a>'+
        '<a class="ug-action" href="'+url+sceneURL(u,!build)+'">'+action+'</a></li>');
    }
  }
  const featured=items.length>smallLimit&&pick.size>0&&pick.size<items.length;
  const groups=[...names].filter(([key])=>key==='all'||(key==='start'?featured:counts.size>1&&counts.has(key)));
  const menu=groups.map(([key,label])=>'<button type="button" data-group="'+e(key)+'"><span>'+e(label)+'</span><small></small></button>').join('');
  const shortMenu=groups.map(([key,label])=>'<option value="'+e(key)+'" data-label="'+e(label)+'">'+e(label)+'</option>').join('');
  const groupLabel=t('用法分类','Use category'),cmdLabel=t('筛选命令','Filter by command');
  const btn=(k,txt)=>'<button type="button" data-page="'+k+'">'+txt+'</button>';
  return '<div data-guide data-initial="'+groups[0][0]+'" class="ug'+(groups.length>1?' ug-split':'')+'">'+
    '<nav class="ug-menu" aria-label="'+groupLabel+'"'+(groups.length>1?'':' hidden')+'>'+menu+'</nav>'+
    '<div class="ug-main"><div class="ug-top">'+
    '<select aria-label="'+groupLabel+'" data-category-picker'+(groups.length>1?'':' hidden')+'>'+shortMenu+'</select>'+
    '<h2 tabindex="-1" data-guide-heading></h2>'+
    '<select data-command-picker aria-label="'+cmdLabel+'"'+(commands.length>1?'':' hidden')+'><option value="">'+t('全部命令','All commands')+'</option>'+commands.join('')+'</select></div>'+
    '<p data-guide-empty hidden>'+t('没有匹配的用法，试试其他命令或参数。','No matches. Try a different command or flag.')+' <button type="button" data-reset>'+t('重置筛选','Reset filters')+'</button></p>'+
    '<ul class="ug-rows">'+items.join('')+'</ul>'+
    '<div class="ug-footer"><button type="button" data-show-all>'+t('查看全部用法','View all uses')+' ('+items.length+') →</button>'+
    '<div data-pages hidden>'+btn('prev',t('上一页','Previous'))+'<select aria-label="'+t('选择页码','Page')+'" data-page-picker></select>'+btn('next',t('下一页','Next'))+'</div></div>'+
    '</div></div>';
}

export function mountGuide(event){
  const list=document.querySelector('[data-guide]');
  if(!list||list.guideState)return;
  const {field,scoped}=window.HubRank;
  const root=list.closest('.app-shell'),q=selector=>root.querySelector(selector);
  const zh=document.documentElement.lang.startsWith('zh');
  const input=q('[data-manual-query]'),clear=q('[data-ref-clear]'),status=q('[data-ref-status]');
  const byKind=q('[data-category-picker]'),byCmd=q('[data-command-picker]'),byPage=q('[data-page-picker]');
  const heading=q('[data-guide-heading]'),results=q('.ug-rows'),groups=Array.from(list.querySelectorAll('[data-group]'));
  const commands=new Map(Array.from(byCmd.options,o=>[o.value,field(o.dataset.refHead,o.dataset.refGroup)]));
  const rows=Array.from(results.children,node=>{
    const d=node.dataset;
    return {node,parent:commands.get(d.command),command:d.command,category:d.category,pick:Number(d.pick),
      field:field(d.refHead,d.refRow,d.short),facts:JSON.parse(d.refSignals)};
  });
  const initial=list.dataset.initial;
  const search=new URL(location.href).searchParams.get('find')?.trim().slice(0,180)||'';
  const state={category:search?'all':initial,command:'',page:1,query:search,...event?.detail?.guide};
  let visible=[];
  list.guideState=()=>({...state});
  input.value=state.query;
  q('[data-ref-filter]').hidden=false;
  function draw(reveal=false){
    const {match}=scoped(state.query,window.HubIntent);
    const out=filterRows(rows,match,state);
    const {counts,total,pages,current,offset}=out;
    state.page=current;
    byCmd.value=state.command;byKind.value=state.category;
    for(const option of byCmd.options){
      if(!option.value)continue;
      const hits=out.commands.get(option.value)||0;
      option.hidden=option.disabled=!hits;
      option.textContent=option.dataset.label+' ('+hits+')';
    }
    for(const [i,button] of groups.entries()){
      const key=button.dataset.group,option=byKind.options[i],n=counts.get(key)||0;
      button.setAttribute('aria-pressed',String(state.category===key));
      button.querySelector('small').textContent=n;
      button.hidden=option.hidden=key!=='all'&&state.category!==key&&(n===0||key==='start'&&(!!state.query||!!state.command));
      button.disabled=option.disabled=key!=='all'&&n===0;
      option.textContent=option.dataset.label+' ('+n+')';
    }
    const label=byKind.selectedOptions[0].dataset.label;
    heading.textContent=state.category==='all'&&state.query?(zh?'搜索结果':'Results'):label;
    const range=pages>1?(offset+1)+'–'+(offset+out.visible.length)+' / ':'';
    const count=total+(zh?' 种用法':total===1?' use':' uses');
    status.textContent=state.category==='start'?
      (zh?'从 '+rows.length+' 种用法中精选 '+total+' 种':total+' picks from '+rows.length+' uses'):range+count;
    clear.hidden=!state.query;
    q('[data-guide-empty]').hidden=total>0;
    q('[data-show-all]').hidden=state.category!=='start'||!!state.command||!!state.query;
    q('[data-pages]').hidden=pages===1;
    if(byPage.length!==pages){
      byPage.replaceChildren(...Array.from({length:pages},(_,i)=>new Option((i+1)+' / '+pages,String(i+1))));
    }
    byPage.value=String(current);
    q('[data-page="prev"]').disabled=current===1;
    q('[data-page="next"]').disabled=current===pages;
    for(const r of visible)r.node.hidden=true;
    visible=out.visible;
    for(const r of visible)r.node.hidden=false;
    results.prepend(...visible.map(r=>r.node));
    if(reveal&&document.activeElement!==byKind&&document.activeElement!==byCmd){
      heading.focus({preventScroll:true});
      if(list.getBoundingClientRect().top<q('[data-ref-toolbar]').getBoundingClientRect().bottom)
        list.scrollIntoView({behavior:'instant',block:'start'});
    }
    list.dispatchEvent(new Event('guide-change',{bubbles:true}));
  }
  const choose=key=>{state.category=key;state.page=1;draw(true);};
  for(const b of groups)b.onclick=()=>choose(b.dataset.group);
  byKind.onchange=()=>choose(byKind.value);
  byCmd.onchange=()=>{state.command=byCmd.value;choose('all');};
  q('[data-show-all]').onclick=()=>{input.value=state.command=state.query='';choose('all');};
  q('[data-reset]').onclick=()=>{input.value=state.command=state.query='';choose(initial);input.focus({preventScroll:true});};
  byPage.onchange=()=>{state.page=Number(byPage.value);draw(true);};
  for(const b of list.querySelectorAll('[data-page]'))b.onclick=()=>{state.page+=b.dataset.page==='prev'?-1:1;draw(true);};
  input.addEventListener('input',()=>{
    state.query=input.value.trim();
    state.command='';state.category=state.query?'all':initial;state.page=1;
    draw();
  });
  clear.onclick=()=>{input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));input.focus({preventScroll:true});};
  draw();
}

export function filterRows(rows,match,{category,command,page,query}){
  const counts=new Map(),commands=new Map(),matches=[];
  for(const row of rows){
    const score=query?match(row.parent,row.field,row.facts):0;
    if(score<0)continue;
    commands.set(row.command,1+(commands.get(row.command)||0));
    if(command&&row.command!==command)continue;
    for(const k of ['all',row.category,...(row.pick>=0?['start']:[])])counts.set(k,(counts.get(k)||0)+1);
    if(category==='all'||(category==='start'?row.pick>=0:row.category===category))matches.push({row,score});
  }
  matches.sort((a,b)=>b.score-a.score||(category==='start'?a.row.pick-b.row.pick:0));
  const total=matches.length,pages=Math.max(1,Math.ceil(total/pageSize)),current=Math.min(pages,Math.max(1,page));
  const offset=(current-1)*pageSize;
  return {counts,commands,total,pages,current,offset,visible:matches.slice(offset,offset+pageSize).map(x=>x.row)};
}
