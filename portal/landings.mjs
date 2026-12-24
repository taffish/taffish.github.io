import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {safe} from '../common.mjs';
import {esc,localized} from './text.mjs';
import {livePath} from '../runtime/live/routes.mjs';
import {repeatSection} from './repeat.mjs';
import {picks} from '../runtime/live/picks.mjs';
import {reportLinks} from '../runtime/live/report-links.mjs';
import {paramBrief} from '../ai/text.mjs';

// This is the small, no-script entry to an App, not a second renderer for
// commands. Link to the existing reader and the same version's text guide.
const label=(lang)=>(zh,en)=>lang==='zh'?zh:en;
const directory=(lang,app,version)=>'/'+lang+'/apps/'+app+'/'+(version?version+'/':'');
const external=(href,text)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(href)+'">'+text+' ↗</a>';
const shortcut=(href,text)=>'<a href="'+esc(href)+'">'+text+'</a>';
const compact=(s,max)=>Array.from(String(s).replace(/\s+/gu,' ').trim()).slice(0,max+1)
  .map((c,i)=>i===max?'…':c).join('');

// Share the reader's real, script-independent navigation at every depth.
const headers=new Map();
function readerHeader(lang,localePath){
  if(!headers.has(lang)){
    const source=readFileSync(new URL('../shells/'+lang+'.html',import.meta.url),'utf8');
    const header=source.match(/<nav class="resource-links"[\s\S]*?<\/header>/)?.[0];
    assert(header&&['zh','en'].every(key=>header.includes('href="/'+key+'/app.html"')),'Missing reader navigation');
    headers.set(lang,header.replace(/>\s+</g,'><'));
  }
  return headers.get(lang).replace(/href="\/(en|zh)\/app\.html"/g,(_,key)=>'href="'+esc(localePath(key))+'"');
}

export function chrome(lang,app,version,title,description,content,localePath=key=>directory(key,app,version),enhance=!version){
  const t=label(lang),home='/'+lang+'/';
  const language=(key,name)=>'<a class="lang-button" lang="'+key+'" href="'+localePath(key)+'"'+
    (key===lang?' aria-current="true"':'')+'>'+name+'</a>';
  return `<!doctype html><html lang="${t('zh-CN','en')}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b4fb3">
<title>${esc(title)} · TAFFISH Hub</title><meta name="description" content="${esc(compact(description,215))}">
<link rel="icon" href="/assets/official/taffish-logo.webp"><script src="/assets/official/appearance.js"></script>
<link rel="stylesheet" href="/assets/official/nav.css"><link rel="stylesheet" href="/assets/official/appearance.css">
<link rel="stylesheet" href="/assets/landings.css"><script defer src="/assets/official/nav.js"></script>
${app?'<link rel="stylesheet" href="/assets/official/header-local.css"><link rel="stylesheet" href="/assets/directory-kit.css"><link rel="stylesheet" href="/assets/release-reader.css">':''}
${app&&enhance?'<script defer src="/assets/release-reader.js"></script>':''}
</head><body class="classic-home atlas landing"><a class="skip" href="#content">${t('跳到正文','Skip to content')}</a>
${app?readerHeader(lang,localePath):`<header class="site-header"><a class="brand" href="${home}" aria-label="TAFFISH Hub"><img src="/assets/official/taffish-logo.webp" width="46" height="46" alt=""><span>TAFFISH Hub</span></a>
<nav class="nav-links" id="primary-navigation" aria-label="${t('主导航','Navigation')}"><a href="${home}">${t('首页','Home')}</a><a href="${home}browse/">${t('浏览','Browse')}</a><a href="${home}flows/">${t('工作流','Flows')}</a><a href="${home}tasks/">${t('用法词典','Usage dictionary')}</a></nav>
<div class="header-actions"><button hidden class="nav-toggle" aria-controls="primary-navigation" aria-expanded="false" aria-label="${t('菜单','Menu')}"><img src="/assets/official/menu.svg" width="24" height="24" alt=""></button>
<div class="language-switch" role="group" aria-label="${t('语言','Language')}">${language('en','EN')}${language('zh','中文')}</div></div></header>`}
<main id="content"${app?' class="dk"':''}>${content}</main>
<footer><a href="${home}">TAFFISH Hub</a><a href="/llms.txt">AI / Text</a><a href="${home}notices.html">${t('来源与声明','Sources and notices')}</a></footer></body></html>`;
}

function heading(v,t,metrics,edition=false){
  const counts=metrics.map(([name,n,url])=>{
    const count=n.toLocaleString('en-US');
    const text=url?'<a href="'+esc(url)+'" aria-label="'+esc(name+' · '+count)+'">'+count+'</a>':count;
    return '<div><dt>'+name+'</dt><dd>'+text+'</dd></div>';
  }).join('');
  const summary=v.summary&&v.summary!==v.app?'<p class="p-sub" lang="en">'+esc(v.summary)+'</p>':
    '<p class="p-sub">'+(edition?t('此版本未提供简介。','No summary for this release.'):
    t('按项目记录选择版本。','Choose the release recorded in your project.'))+'</p>';
  return `<header class="dk-head"><div><p class="p-kicker">${v.kind==='flow'?'WORKFLOW':'TOOL'}</p>
    <h1>${v.app}${edition?' <code>'+v.version+'</code>':''}</h1>${summary}</div>
    <dl class="dk-totals">${counts}</dl></header>`;
}

function availability(v,t){
  if(v.bindingStatus==='unknown')return t('描述尚未核实','Guide not verified');
  if(v.bindingStatus==='conflict')return t('描述来源有冲突','Conflicting guide sources');
  if(!v.help)return t('暂无结构化用法','No structured guide');
  const m=v.manifest;
  return t(m.binding==='catalog'?'参数库':'随包',m.binding==='catalog'?'Catalog':'Bundled')+' · '+esc(m.profile)+' · '+t('修订 ','rev ')+esc(m.description_revision);
}

function appLanding(lang,app,group){
  const t=label(lang),current=group.find(r=>r.v.default)?.v,count=group.length;
  const countText=t(count+' 个收录版本',count+' indexed release'+(count===1?'':'s'));
  const decision=current?t('默认版本 ','Default release ')+current.version:t('未指定默认版本','No default release');
  const rows=group.map(({v})=>{
    const landing=directory(lang,app,v.version);
    return `<li data-reader="${esc(livePath(landing+'index.html'))}"><a href="${landing}"><code>${v.version}</code>
    ${v.default?'<b>'+t('默认','Default')+'</b>':''}<span>${availability(v,t)}</span></a></li>`;
  }).join('');
  const head=heading(current??{app,kind:group[0].v.kind},t,[
    [t('收录版本','Versions'),count],
    [t('有用法','With guides'),group.filter(({v})=>v.help).length]
  ]);
  return chrome(lang,app,null,app+' · '+t('全部版本','All versions'),
    app+' · '+countText+' · '+decision+(current?.summary?' — '+current.summary:''),
    `${head}
    <section class="release-index"><div class="release-caption"><h2>${t('全部版本','All versions')}</h2><p>${decision}</p></div>
    <ul class="listing">${rows}</ul></section>
    <p class="row">${shortcut('/'+lang+'/browse/',t('应用目录','App directory'))}
    ${shortcut('/ai/'+app+'/index.json',t('版本目录 · JSON','Release directory · JSON'))}</p>`);
}

export const highlights=r=>picks(r,4);

// Use only this scenario's declared inputs. A partial list is illustrative,
// not a claim about required arguments or the selected combination.
function sampleFields(c,s,t){
  const byId=new Map((c.p.inputs??[]).map(i=>[i.id,i])),shown=[];
  for(const ref of s.common?.length?s.common:s.inputs??[]){
    const field=byId.get(ref.input);
    if(!field||ref.segments?.length)continue;
    const text=paramBrief(field);
    if(text.length>140)continue;
    shown.push('<code>'+esc(text)+'</code>');
    if(shown.length===3)break;
  }
  return shown.length?'<p class="sample-fields">'+t('部分参数与类型','Selected inputs and types')+' · '+shown.join(' · ')+'</p>':'';
}

function examples(lang,r,live){
  const t=label(lang);
  const path='/ai/'+r.v.app+'/'+r.v.version+'/';
  // book() keeps the primary sheet even for interned or paginated commands.
  const sheet=c=>path+'commands/'+c.slug+'.md';
  const items=highlights(r).map(({c,u})=>{
    const cmd='commands/'+c.slug+'/index.html';
    const url=live(cmd+'?usage='+u.slug+'#usage-'+u.slug);
    const text=localized(u.s,lang)||u.s.key;
    const caption=Array.isArray(c.p.baseCommand)?c.p.baseCommand.join(' '):c.p.baseCommand;
    return `<li data-reader="${esc(url)}"><a href="${esc(sheet(c))}"><span${lang==='zh'&&text===u.s.label?' lang="en"':''}>${esc(compact(text,120))}</span>
      <code>${esc(compact(caption||c.p.id,80))}</code></a>${sampleFields(c,u.s,t)}</li>`;
  }).join('');
  const commands=r.commands.map(c=>shortcut(sheet(c),esc(c.p.id))).join(' ');
  return `<section class="release-uses"><h2>${t('用法指南','Usage guide')}</h2>
    ${items?`<ul class="listing uses">${items}</ul><small>${t('命令仅标识入口。CWL 类型后缀 ? 表示可空；是否必填请核对具体用法。','Entry names are not complete invocations. A CWL type ending in ? allows null. Check the specific use for required inputs.')}</small>`:''}
    <details class="release-sheets" id="commands"><summary>${t('命令原文','Command references')} · Markdown (${r.commands.length})</summary>
      <div class="row">${commands}</div></details>
    <div class="row">${shortcut(path+'lookup.json',t('命令与参数索引','Command lookup')+' · JSON')}
      ${shortcut('/data/'+r.v.app+'/'+r.v.version+'/interface.cwl.gz',t('原始描述','Original interface')+' · CWL.gz')}</div>
    <div class="row">${shortcut(live('help/index.html'),t('打开用法指南','Open guide')+' ('+r.v.usages+')')}
      ${shortcut(live('help/commands/index.html'),t('命令与参数','Commands and parameters')+' ('+r.v.entries+')')}</div></section>`;
}

function versionLanding(lang,r,count){
  const t=label(lang),{v,item}=r,{app,version}=v;
  const key=app+'/'+version;
  const live=part=>livePath('/'+lang+'/apps/'+key+'/'+part);
  const commit=item.source_commit;
  assert(commit===v.raw.source.commit&&item.version===version,'Landing does not match AI identity');
  const original=item.original_help?external(item.original_help,t('原版帮助','Original help')):'';
  const name=app+' '+version,kind=v.kind==='flow'?t('工作流','Flow'):t('工具','Tool');
  const title=name+' · '+(v.help?t('安装与用法','Installation and usage'):t('版本与安装','Release and installation'));
  const status=availability(v,t);
  const reportInfo=v.example_reports?' · '+t('含公开示例报告','Public example reports available'):'';
  const metrics=[[t('版本','Versions'),count,directory(lang,app)]];
  if(v.help)metrics.push([t('用法','Uses'),v.usages,live('help/index.html')],
    [t('命令','Commands'),v.entries,live('help/commands/index.html')]);
  return chrome(lang,app,version,title,name+' · '+kind+reportInfo+' · '+status+' — '+(v.summary||app),
    `${heading(v,t,metrics,true)}
    <div class="row"><a class="action" href="${esc(live('index.html'))}">${t('查看应用详情','Open App details')} →</a>
    ${shortcut(directory(lang,app),t('全部版本','All versions'))}${original}${shortcut('/ai/'+key+'/index.md',t('AI 阅读版 · 英文','AI reference'))}</div>
    ${reportLinks(v,t)}
    <noscript>${t('交互详情需要 JavaScript。可直接查阅上方的英文阅读版。','Interactive details require JavaScript. Use the AI reference above for plain text.')}</noscript>
    <section class="release-install"><div class="release-caption"><h2>${t('安装此版本','Install this release')}</h2>
    ${v.default?'<p>'+t('默认版本','Default release')+'</p>':''}</div><pre><code>taf install ${app} ${version}</code></pre>
    ${v.installChain?'<details><summary>'+t('完整安装顺序','Full installation order')+'</summary><pre><code>'+esc(v.installChain.join('\n'))+'</code></pre></details>':''}
    ${item.versioned_launcher?'<p>'+t('版本化启动器：','Versioned launcher: ')+'<code>'+esc(item.versioned_launcher)+'</code></p>':''}
    ${v.platform?.length?'<p>'+t('镜像平台：','Image platforms: ')+esc(v.platform.join(' · '))+'</p>':''}
    <p>${t('用法说明：','Usage guide: ')}${status}</p></section>
    ${v.help?examples(lang,r,live):''}
    ${repeatSection(lang,r)}
    <div class="row"><a href="/data/${key}/record.json" download="${app}-${version}-record.json">${t('下载本版复现记录模板','Download a reproduction worksheet')} · JSON</a>
    <a href="/${lang}/knowledge/">${t('如何核对结果？','How to compare results')}</a>
    <small>${t('填好后保存在自己的项目中，不上传。','Complete and keep in your project. Do not upload.')}</small></div>
    <p class="row">${external(v.repository+'/tree/'+commit,t('封装源码','Package source')+' · '+commit.slice(0,10))}
    ${v.help?shortcut('/data/'+key+'/provenance.json',t('描述来源 · JSON','Guide provenance · JSON')):''}</p>`,undefined,v.help);
}

export function landings({apps,write}){
  for(const [app,group] of apps){
    safe(app);
    assert(group.length&&group.every(({v})=>v.app===app&&safe(v.version)),'Inconsistent App directory');
    assert(group.filter(({v})=>v.default).length<=1,'Multiple defaults');
    for(const lang of ['en','zh']){
      const root=directory(lang,app).slice(1);
      write(root+'index.html',appLanding(lang,app,group));
      for(const r of group)write(root+r.v.version+'/index.html',versionLanding(lang,r,group.length));
    }
  }
}
