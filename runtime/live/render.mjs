import {guide} from './guide.mjs';
import {project,taskHints,titleAndNames} from './task-index.mjs';
import {description,sources,facts,chips} from './overview.mjs';
import {reportLinks} from './report-links.mjs';
import {stepGuide} from './steps.mjs';
import {hash} from './source.mjs';
import {rewrite} from './routes.mjs';
import {model} from '../v1/model.mjs';
import {parseJSON} from '../v1/binding.mjs';
import {esc as e,code,label,refText,typed,inputType,typeDetails,originLabel,interaction,trans,formOf} from '../v1/shared.mjs';
import {stringify} from '../v1/binding.mjs';

function nav(x,t,active,back,cmd){
  const paths=['index.html','help/index.html','help/commands/index.html','builder/index.html'];
  const names=[t('应用概览','Overview'),t('用法指南','Usage guide'),t('命令与参数','Commands & parameters'),t('命令生成器','Command builder')];
  const short=[t('概览','Overview'),t('用法','Uses'),t('参数','Options'),t('生成器','Builder')];
  const links=paths.map((url,i)=>{
    const props=`data-tab="${i}" aria-label="${names[i]}"${i===1?' data-help-kind="cwl"':''}`;
    const label=`<span>${names[i]}</span><span class="ar-short">${short[i]}</span>`;
    if(i&&x.help===false)return `<button type="button" ${props} disabled aria-describedby="ar-missing">${label}</button>`;
    return `<a ${props} href="${back+url}"${active===i?' aria-current="page"':''}${active!==0&&i===1?' id="tasks"':active!==0&&i===2?' id="command-index"':''}>${label}</a>`;
  }).join('');
  const tabs=`<nav class="book-tabs" aria-label="${t('应用导航','App navigation')}">${links}</nav>`;
  if(cmd)return `<div class="entry-navigation">${tabs}<a class="ai-reading" href="${back}../../../../ai/${x.app}/${x.version}/commands/${cmd.slug}.md">${t('AI 阅读版','AI reference')}</a></div>`;
  const search=active===2?t('查找命令、别名或参数','Command, alias or flag'):t('查找任务、命令或参数','Task, command or flag');
  const input=`<div data-ref-filter hidden><label for="ref-query" class="rd-sr">${search}</label><input type="search" id="ref-query" data-manual-query placeholder="${search}" aria-controls="ref-results"><button type="button" data-ref-clear hidden>${t('清空','Clear')}</button></div><a class="rd-back" href="#ref-top">${t('回顶部','Back to top')}</a>`;
  return `<div${active?'':' id="entries"'} class="rd-toolbar" data-ref-toolbar>${tabs}${active?input:''}</div>`;
}
function dataLinks(x,t,back){
  const dir=back+'../../../../data/'+x.app+'/'+x.version+'/';
  return `<span>${t('修订','Rev.')} ${x.m.revision} · ${x.x.origin==='package'?t('随包','From package'):t('正式库','Catalog')}</span> <code>help-v1</code> <a href="${dir}interface.cwl.gz">${t('CWL 原文','Original CWL')}</a> · ${x.review?'<a href="'+dir+'review.json">'+t('审核与署名','Review & attribution')+'</a> · ':''}<a href="${dir}provenance.json">${t('来源与摘要','Provenance')}</a>`;
}
const prose=s=>s?`<div class="term-prose" lang="en">${e(s)}</div>`:'';
const name=i=>label(i);
const spell=i=>{
  const {names,variants}=titleAndNames(i);
  return [...new Set([...names,label(i),...variants])].join(' ');
};
const signals=rows=>'data-ref-signals="'+e(JSON.stringify(rows))+'"';
const brief=i=>i.doc?.match(/^If omitted:\s*(.*)$/m)?.[1]||'—';
const short=s=>e(s.split(/\s+/).filter(x=>/^--?[a-z0-9]/i.test(x)).join(' '));
const type=(i,t)=>e(inputType(i,t));
const omitted=i=>`<span class="qi-omit">${Object.hasOwn(i,'default')?'CWL: '+code(stringify(i.default))+' · ':''}<span lang="en">${e(brief(i))}</span></span>`;
function headings(t){return `<div class="qi-head"><span>${t('参数与说明','Parameter')}</span><span>${t('类型','Type')}</span><span>${t('省略时','If omitted')}</span></div>`}
const spec=(c,t)=>{
  const {p}=c,inside=formOf(p).entry.dispatch==='program',title=p.baseCommand.slice(inside&&p.baseCommand.length>1?1:0).join(' ');
  const badge=originLabel(p,t),kind=inside?'internal':'launcher';
  return {title,badge,tag:`<small class="dx-badge" data-invocation="${kind}">${e(badge)}</small>`,
    attr:`data-invocation-kind="${kind}" data-ref-head="${e([title,...formOf(p).aliases??[]].join(' '))}" data-ref-group="${e([p.label,p.id,p.baseCommand.join(' '),badge,originLabel(p,trans('en')),...formOf(p).aliases??[]].join(' '))}"`};
};
const fieldURL=f=>'?parameter='+f.slug+'#parameter-'+f.slug;
const sceneURL=(u,build)=>build?'?build='+u.slug+'#try':'?usage='+u.slug+'#usage-'+u.slug;
const inputURL=c=>'commands/'+c.slug+'/index.html';

function refCommand(c,t,back){
  const facts=[],forInput=new Map();
  for(const use of c.uses){
    const start=facts.length;
    facts.push(...use.facts);
    for(const {input} of use.s.inputs){
      if(!forInput.has(input))forInput.set(input,[]);
      for(let i=start;i<facts.length;i++)forInput.get(input).push(i);
    }
  }
  const {p,fields,uses}=c,url=back+inputURL(c),{title,tag,attr}=spec(c,t);
  let h=`<h2><a href="${url}">${code(title)}</a></h2>`;
  if(uses.length===1)h=`<div class="command-line">${h}<a class="form-direct" href="${url+sceneURL(uses[0],true)}">${t('生成命令','Build command')}</a></div>`;
  const items=fields.map(f=>{
    const {i}=f,words=spell(i);
    return `<li data-in-uses="${(forInput.get(i.id)??[]).join(',')}" data-ref-head="${e(words)}" data-ref-row="${e(words+' '+i.label)}" data-short="${short(words)}"><div class="qi-name"><h3><a href="${url+fieldURL(f)}">${code(name(i))}</a></h3><p>${e(i.label)}</p></div><span class="qi-type">${type(i,t)}</span>${omitted(i)}</li>`;
  }).join('');
  return `<section class="rd-command fg-word" ${attr} ${signals(facts)}>${h}<div class="fg-word-tags">${tag}</div><p class="fg-gloss">${e(p.label)}</p>${fields.length?`<details><summary>${t('参数','Parameters')} (${fields.length})</summary>${headings(t)}<ul class="rd-fields">${items}</ul></details>`:`<p class="fg-none">${t('本入口没有声明输入参数。','No inputs declared for this entry.')}</p>`}</section>`;
}
function details(title,doc){
  return doc?`<details><summary>${e(title)}</summary>${doc}</details>`:'';
}
function conditions(rules,t){
  return rules?.length?'<ul>'+rules.map(r=>`<li><small>${e(r.severity)}</small> ${prose(r.doc)}</li>`).join('')+'</ul>':'';
}
function scenario(c,u,t){
  const {s}=u,f=formOf(c.p);
  const links=s.inputs.map(ref=>{
    const a=c.fields.find(field=>field.i.id===ref.input);
    return `<a href="${fieldURL(a)}">${e(ref.segments?refText(ref):name(a.i))}</a>`;
  });
  const demos=(s.examples??[]).map((ex,k)=>`<section class="term-example"><h4>${t('示例','Example')} ${k+1}</h4>${prose(ex.doc)}
    <dl class="term-values">${ex.values.map(v=>`<dt>${code(refText(v.ref))}</dt><dd>${code(stringify(v.value))}</dd>`).join('')}</dl>
    ${prose(ex.context.stdin.sourceHint)}<small>${t('示例值不是默认值，资源名仅作示意。','Sample values are not defaults. Resource hints are placeholders.')}</small></section>`).join('');
  const results=s.results.map(k=>f.results.find(card=>card.key===k)).map(r=>`<div class="term-result"><strong>${e(r.label)}</strong> <small>${e(r.kind)} · ${e(r.quantity)}${r.when?' · '+t('有条件','Conditional'):''}</small>${prose(r.doc)}</div>`).join('');
  const effects=(f.effects??[]).map(r=>`<div class="term-result"><strong>${e(r.kind||r.key)}</strong>${prose(r.doc)}</div>`).join('');
  const rules=conditions(s.rules,t);
  return `<article class="scenario" id="usage-${u.slug}"><h3>${e(s.label)}</h3><div class="scenario-body"><div class="use-content">${prose(s.doc)}
    <h4>${t('输入与条件','Inputs & conditions')}</h4><p><b>stdin:</b> ${e(s.context.stdin)} · ${e(interaction(s,t))}</p>
    ${prose(s.interaction?.doc)}<p>${t('适用范围','Scope')}：${e(s.inputScope)} · ${t('列出不等于必填','Listed does not imply required')}</p>
    ${links.length?'<p>'+links.join(' · ')+'</p>':''}
    ${details(t('本用法的条件','Usage constraints'),rules)}${details(t('入口规则','Entry rules'),conditions(f.rules,t))}
    ${stepGuide(u,t)}${demos}</div><div class="book-results"><h4>${t('预期输出','Expected results')}</h4>
    ${results||t('未列出结果卡，不代表没有输出。','No cards declared; outputs may still exist.')}
    ${effects?'<h4>'+t('本命令可能的写入或删除','Possible changes from this command')+'</h4>'+effects:''}
    </div></div></article>`;
}

function parameter(f,t){
  const {i,slug}=f;
  const a=typed(i.type), options=a.type==='array'?typed(a.items):a;
  const symbols=options.type==='enum'?options.symbols.filter(value=>!i['taffish:choices']?.some(c=>c.symbol===value)):[];
  const doc=i.doc.split('\n'),parts=doc.map(line=>line.match(/^([^:]+):\s*(.*)$/));
  const content=parts.every(Boolean)?'<dl class="qi-doc" lang="en">'+parts.map(([,k,v])=>`<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join('')+'</dl>':prose(i.doc);
  return `<details open class="parameter-entry" id="parameter-${slug}"><summary><h3 class="fg-field-heading"><span class="qi-name"><a href="${fieldURL(f)}">${code(name(i))}</a><span class="fg-field-label">${e(i.label)}</span></span><span class="qi-type">${type(i,t)}</span>${omitted(i)}</h3></summary>
    ${symbols.length?'<p>'+t('可选值：','Choices: ')+symbols.map(code).join(' · ')+'</p>':''}
    ${content}
    <details class="cwl-type"><summary>${t('CWL 类型与标识','CWL type and ID')}</summary>${typeDetails(i,t)}</details>
   ${(i['taffish:choices']??[]).map(c=>`<p>${code([c.symbol,...c.aliases??[]].join(' / '))} ${e(c.doc)}</p>`).join('')}</details>`;
}
function command(x,c,t){
  const {p,fields,uses}=c,f=formOf(p),{tag,title}=spec(c,t);
  const app=e(x.app+' '+x.version),back='../../';
  const prefix=p.baseCommand.join(' ');
  const cov=p['taffish:coverage'];
  return `<div class="term-doc book"><nav class="term-trail"><a data-reader-back href="../../../../../browse/index.html">${t('浏览应用','Browse')}</a> / <a href="../../index.html">${app}</a><span data-book-crumb></span></nav>
    ${nav(x,t,2,back,c)}<header class="term-title"><p>${app}</p><h1 class="fg-cmd-title">${code(title)}</h1><nav class="book-tools" hidden></nav></header>
    <aside class="dx-identity">${tag}<p class="fg-gloss">${e(p.label)}</p><dl><div><dt>${t('调用前缀','Invocation prefix')}</dt><dd>${code(prefix)}</dd></div><div><dt>${t('入口','Entry')}</dt><dd>${code(p.id)}</dd></div></dl><p>${t('请核实启动器和实际安装版本。','Check your launcher and installed version.')}</p></aside><p class="term-intro">${e(p.doc)}</p>
    <section id="usages"><h2>${t('用法与示例','Usage & examples')}</h2><ul class="book-index">${uses.map(u=>`<li><a href="${sceneURL(u,false)}">${e(u.s.label)}</a><a class="book-action" data-scene-key="${e(u.s.key)}" href="${sceneURL(u,true)}">${t('生成命令','Build command')}</a></li>`).join('')}</ul>${uses.map(u=>scenario(c,u,t)).join('')}</section>
    <section id="parameters"><h2>${t('参数速查','Parameter reference')}</h2>${fields.length?headings(t)+fields.map(f=>parameter(f,t)).join(''):t('未声明输入参数。','No inputs declared.')}</section>
    ${details(t('通用规则','Entry rules'),conditions(f.rules,t))}
    ${details(t('覆盖情况与限制','Coverage and limitations'),prose(cov.basis)+(cov.gaps??[]).map(g=>code(g.area+' · '+g.impact)+prose(g.doc)).join(''))}
    <details id="try" open data-v1="${x.sha256}" data-source="../../../../../../data/${x.app}/${x.version}/interface.cwl.gz" data-entry="${e(p.id)}" data-css="../../../../../../assets/form.css"><summary>${t('试填参数','Try inputs')}</summary><p>${t('按当前版本生成终端草稿，不执行命令。','Draft a command for this version. No execution.')}</p><noscript>${t('交互试填需要 JavaScript。','Interactive editing requires JavaScript.')}</noscript><div id="hub-form"></div></details>
    <p class="term-meta">${dataLinks(x,t,back)}</p></div><p class="reading-end"><a href="#content">${t('回到顶部','Back to top')}</a></p><a class="reading-top" href="#content">↑</a>`;
}


async function routes(keys){
  const seen=new Set(),out=[];
  for(let k of keys){
    if(!/^[a-z0-9][a-z0-9_.-]*$/i.test(k)||seen.has(k.toLowerCase()))k='key-'+(await hash(new TextEncoder().encode(k))).slice(0,20);
    if(seen.has(k.toLowerCase()))throw Error('Ambiguous key');
    seen.add(k.toLowerCase());out.push(k);
  }
  return out;
}
const documents=new WeakMap();
export async function derive(v,bytes){
  if(documents.has(v)&&documents.get(v).bytes===bytes)return documents.get(v);
  const {app,version,manifest}=v,doc=parseJSON(new TextDecoder().decode(bytes)),m=model(doc);
  if(m.app.appName!==app||m.app.version!==version||m.app.repository!==v.repository||m.revision!==manifest.description_revision)throw Error('Wrong CWL identity');
  const ids=await routes(m.entries.map(p=>p.id.slice(1)));
  const commands=await Promise.all(m.entries.map(async(p,k)=>{
    const form=formOf(p),us=await routes(form.scenarios.map(s=>s.key)),fs=await routes(p.inputs.map(i=>i.id));
    const uses=form.scenarios.map((s,j)=>{
      const steps=(form.slots||[]).filter(slot=>slot.uses.includes(s.key)).map(slot=>({slot,...v.resolved?.find(it=>it.entry===p.id&&it.key===slot.key)}));
      const hints=taskHints(p,s);
      return {s,slug:us[j],steps,hints,facts:project(p,s,hints,v)};
    });
    return {p,slug:ids[k],uses,fields:p.inputs.map((i,j)=>({i,slug:fs[j]}))};
  }));
  const x={bytes,app,version,v,doc,m,commands,x:{origin:manifest.source},review:manifest.review_sha256,sha256:manifest.interface_sha256};
  documents.set(v,x);return x;
}
export async function render(source,{app,version,lang,part,base}){
  const group=await source.getApp(app),v=group.find(x=>x.version===version),t=trans(lang);
  if(!v)throw Error('Version not found');
  const mode=['index.html','help/index.html','help/commands/index.html','builder/index.html'].indexOf(part);
  const depth=part.split('/').length-1,back='../'.repeat(depth);
  const trail=`<nav class="term-trail"><a data-reader-back href="${back}../../../browse/index.html">${t('浏览应用','Browse apps')}</a></nav>`;
  const metric=(n,label,path,attr)=>`<a ${attr} href="${path}"><strong>${n}</strong> <span>${label}</span></a>`;
  const stats=`<div class="ar-stats">`+
    metric(group.length,t('版本',group.length===1?'Version':'Versions'),back+'../','data-version-list')+
    (v.help?metric(v.usages,t('用法',v.usages===1?'Use':'Uses'),back+'help/index.html','data-reader-tab')+
      metric(v.entries,t('命令入口',v.entries===1?'Command':'Commands'),back+'help/commands/index.html','data-reader-tab'):'')+'</div>';
  const title=`<div class="app-identity"><h1>${e(app)} <small>${e(version)}</small></h1>${stats}</div>`;
  const picker=chips(v,group,t,1+depth,mode>0?part:'index.html',lang);
  const src=sources(v,t,true,depth).links;
  const header=`<header class="app-header"><div class="ar-top">${trail}<span>${v.kind==='flow'?'WORKFLOW':'TOOL'}</span></div>${title}
    ${description(v,t)}<div class="ar-resources">${picker}${src}</div></header>`;
  const tabs=nav(v,t,mode<0?2:mode,back);
  const names=[t('应用概览','Overview'),t('用法指南','Usage guide'),t('命令与参数','Commands & parameters'),t('命令生成器','Command builder')];
  const result=(html,name=names[mode])=>({body:rewrite(html,base),title:app+' '+version+' · '+(name||t('命令','Command'))+' · TAFFISH Hub'});
  if(part==='flow-map/index.html'){
    const art=await source.getMap(v,lang);
    if(!art.map)throw Error('Map not available');return result(art.map,t('流程导览','Flow guide'));
  }
  if(!mode){
    const {sheet=''}=await source.getMap(v,lang);
    const copy=(code,id)=>`<div class="ref-install"><pre><code id="${id}">${e(code)}</code></pre><button hidden type="button" data-copy-install>${t('复制命令','Copy command')}</button><span aria-live="polite" data-copy-status></span></div>`;
    const options=[
      v.default?`<details><summary>${t('按默认版本安装','Install the default version')}</summary>${copy('taf install '+v.app,'install-default')}</details>`:'',
      v.installChain?`<details><summary>${t('按顺序安装依赖与本版','Install dependencies and this version in order')} · ${v.installChain.length}</summary>${copy(v.installChain.join('\n'),'install-chain')}</details>`:
        v.installChain===null?`<p>${t('依赖版本未完全确定，请先核对下方依赖。','Check unresolved dependencies below before installing.')}</p>`:''
    ].join('');
    const install=`<section class="ref-panel" id="install"><h2>${t('安装此版本','Install this version')}</h2>${copy('taf install '+app+' '+version,'install-command')}${options}
      ${v.launcher?`<p>${t('版本化启动器','Versioned launcher')} <code>${e(v.launcher)}</code></p>`:''}</section>`;
    const other=group.find(w=>w.help);
    const why=v.bindingStatus==='unknown'?t('本版描述尚未核实','Guide not yet verified'):v.bindingStatus==='conflict'?t('本版描述来源有冲突','Conflicting guide sources'):t('本版暂无结构化用法','No structured guide for this version');
    const missing=`<aside id="ar-missing"><strong>${why}</strong><p>${v.raw.paths?.help?t('仍可安装此版本，点击上方「原版帮助」查看参数。','You can still install this release. See Original help above for options.'):t('仍可查看本版资料和安装命令。','Release details and installation are available.')}</p>
      ${other?`<a data-reader-tab href="../${other.version}/help/index.html">${t(`查看 ${e(other.version)} 的用法`,`View the guide for ${e(other.version)}`)} →</a>`:''}</aside>`;
    const hints=(v.highlights||[]).map(h=>`<li><a href="commands/${e(h.command)}/index.html?usage=${e(h.usage)}#usage-${e(h.usage)}"><span${lang==='zh'&&!h.zh?' lang="en"':''}>${e(lang==='zh'?h.zh||h.label:h.label)}</span><code>${e(h.title)}</code></a></li>`).join('');
    const picks=hints?`<section id="app-highlights"><div><h2>${names[1]}</h2><a data-reader-tab href="help/index.html">${t('打开用法指南','Open guide')} (${v.usages}) →</a></div><ul>${hints}</ul></section>`:'';
    const extra=v.help?dataLinks({...v,m:{revision:v.manifest.description_revision},x:{origin:v.manifest.source},review:v.manifest.review_sha256},t,back).replace('<code>help-v1</code>',code(v.manifest.profile)):'';
    const repeat=`<section class="ar-files"><h2>${t('复现与资料','Reproduction & sources')}</h2><div><a href="/${lang}/apps/${app}/${version}/#reproduce">${t('本版复现记录','Reproduction notes')}</a>
      <a href="/data/${app}/${version}/record.json" download="record.json">${t('下载空白记录模板','Download blank worksheet')} (JSON)</a></div>
      ${extra?`<div class="rd-sources">${extra}</div>`:''}</section>`;
    return result(`<div class="term-doc ref-overview app-shell" id="ref-top">${header}${tabs}${v.help?'':missing}${reportLinks(v,t)}${install}${sheet}${picks}${facts(v,t,key=>v.dep?.[key])}${repeat}</div>`);
  }
  if(!v.help)throw Error('No description for this version');
  const bytes=await source.getInterface(v),manifest=v.manifest;
  if(manifest.profile!=='help-v1')throw Error('Unsupported profile');
  const x=await derive(v,bytes);
  if(mode<0){
    const c=x.commands.find(c=>inputURL(c)===part);
    if(!c)throw Error('Unknown entry');
    return {...result(command(x,c,t),c.p.baseCommand.join(' ')),entry:c.p,sha256:x.sha256,bytes};
  }
  const name=mode===1?'tasks':mode===2?'commands':'builder',top=header+tabs;
      const summary=mode===2?x.v.entries+t(' 个入口',' entries'):x.v.usages+t(' 种用法',' uses');
      const body=`<div id="ref-top" class="term-doc rd app-shell" data-reference="${name}">${top}
        <div class="app-context"><p>${mode===2?names[mode]+' · '+summary:'<span data-ref-status role="status" aria-live="polite"></span>'}</p><details id="sources"><summary>${t('本版资料','Sources')} · ${'help-v1'}</summary><div class="rd-sources">${dataLinks(x,t,back)}</div></details></div>
        ${mode===2?'<div class="rd-count"><span data-ref-status role="status" aria-live="polite"></span></div><p data-ref-empty hidden>'+t('无匹配项。试试命令名或选项名。','No matches. Try another command or flag.')+'</p>':''}
        ${mode===3?'<p class="book-intro">'+t('选择用法，试填参数并复制终端命令草稿。不上传文件，不执行命令。','Choose a task, fill in parameters and copy a terminal draft. No uploads or execution.')+'</p>':''}
        <div id="ref-results">${mode===2?x.commands.map(c=>refCommand(c,t,back)).join(''):guide(x,t,{build:mode===3,spec,spell,short,sceneURL,commandURL:c=>back+inputURL(c)})}</div><p class="rd-end"><a href="#ref-top">${t('返回手册顶部','Back to top')}</a></p></div>`;
  return result(body);
}
