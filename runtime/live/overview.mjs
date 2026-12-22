import {esc} from '../v1/shared.mjs';
import {livePath} from './routes.mjs';
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9][\w.+-]*$/.test(x);
const id=v=>v.app+'/'+v.version;
const recent=(a,b)=>(b.updated||'').localeCompare(a.updated||'')||id(a).localeCompare(id(b),'en');
const order=(a,b)=>Number(b.default)-Number(a.default)||recent(a,b);
const tFor=lang=>(zh,en)=>lang==='zh'?zh:en;
const safe=url=>{
  if(!/^https:\/\/[^\s"<>]+$/i.test(url??'')||!URL.canParse(url))return false;
  const parsed=new URL(url);
  return !parsed.username&&!parsed.password;
};
const link=(url,label,attrs='')=>safe(url)
  ?`<a href="${esc(url)}"${attrs} target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:'';
const noData=t=>t('未提供','Not provided');

function chips(current,group,t,depth=1,part='index.html',lang='en'){
  const n=group.length,unset=!group.some(v=>v.default);
  const warning=unset?`<span class="ar-unset">${t('未指定默认版本','No default version')}</span>`:'';
  if(n===1)return warning;
  const visible=group.slice(0,5);
  if(!visible.includes(current))visible[4]=current;
  const dest=v=>v.help?part:'index.html';
  const hint=v=>!v.help?t('仅概览','Overview only'):t('含用法','Includes guide');
  const chip=v=>{
    const title=esc(v.version)+(!v.help&&group.some(w=>w.help)?`<small>${hint(v)}</small>`:'')+(v.default?`<small>${t('默认','Default')}</small>`:'');
    const attrs=`title="${hint(v)}"`;
    return v===current?`<li><span aria-current="page" ${attrs}>${title}</span></li>`:
      `<li><a href="${'../'.repeat(depth)}${v.version}/${dest(v)}" ${attrs}>${title}</a></li>`;
  };
  const name=t('切换版本','Version');
  const options=group.map(v=>{
    const href=livePath(`/${lang}/apps/${v.app}/${v.version}/${dest(v)}`);
    return `<option value="${esc(href)}"${v===current?' selected':''}>${esc(v.version)}${v.default?t(' · 默认',' · Default'):''} · ${hint(v)}</option>`;
  }).join('');
  return `<div id="versions" class="ref-versions" data-version-total="${n}">
    <span class="ar-version-label">${t('版本','Versions')}</span><ul class="ref-chips" data-visible-versions>${visible.map(chip).join('')}</ul>
    <label class="ar-select${n>5?' ar-more':''}"><span>${n>5?t('更多版本','Versions'):name}</span><select data-version-picker aria-label="${name}">${options}</select></label>${warning}</div>`;
}

function sources(v,t,withHelp,depth=0){
  const {repository,raw:{paths,source,upstream}}=v;
  const repo=link(repository,t('TAFFISH 封装仓库','Package'),' data-package-repo');
  const web=[upstream?.repository,upstream?.homepage,upstream?.release_url].find(safe);
  const project=web&&web.replace(/\/$/,'')!==repository?.replace(/\/$/,'')
    ?link(web,t('上游项目','Upstream'),' data-package-upstream'):'';
  const name=t('原版帮助','Original help');
  const file=paths?.help?.split('/').every(valid)&&/^[0-9a-f]{40}$/i.test(source?.commit)
    ?link(repository+'/blob/'+source.commit+'/'+paths.help,name,' class="ref-action" data-help-kind="original"'):'';
  const original=file||`<button type="button" class="ref-action" data-help-kind="original" disabled>${name} <small>${t('未收录','Unavailable')}</small></button>`;
  const ai=`<a class="ai-reading" href="${'../'.repeat(4+depth)}ai/${id(v)}/index.md">${t('AI 阅读版','AI guide')}</a>`;
  return {original,links:`<div class="ao-sources">${repo}${project}${withHelp?original:''}${ai}</div>`};
}

function evidence(raw,t){
  const {smoke,trust,repository_url,source}=raw;
  const checks=Object.entries(smoke?.backend_results??{}).map(([name,r])=>{
    const policy=smoke.required_backends?.includes(name)?t('必需','Required'):
      smoke.advisory_backends?.includes(name)?t('建议','Advisory'):noData(t);
    const status=r.status==='passed'?t('通过','Passed'):r.status==='failed'?t('失败','Failed'):esc(r.status||noData(t));
    const value=r.status==='passed'?'passed':r.status==='failed'?'failed':'unknown';
    const li=`<li class="dx-${value}"><strong>${esc(name)}</strong> · ${policy} · ${status}</li>`;
    const time=esc(r.checked_at||noData(t)).replace('T',' ').replace(/Z$/,' UTC');
    const row=`<tr><th scope="row">${esc(name)}</th><td>${policy}</td><td>${status}</td><td>${esc(r.platform||noData(t))}</td><td>${time}</td></tr>`;
    const values=[['runtime_version',t('运行时','Runtime')],['runner_image',t('运行环境','Runner')],['policy_generation',t('策略版本','Policy')],['failure_kind',t('异常类别','Failure')],['message',t('说明','Message')],['source_commit','Commit'],['image_digest',t('镜像摘要','Image digest')],['smoke_sha256','Smoke SHA-256']].filter(([key])=>r[key]);
    const details=values.length?`<details class="registry-backend"><summary>${esc(name)} · ${t('运行信息','Evidence')}</summary><dl class="ref-facts">${values.map(([key,k])=>`<div><dt>${k}</dt><dd><code>${esc(r[key])}</code></dd></div>`).join('')}</dl></details>`:'';
    return {li,row,details,rank:smoke.required_backends?.includes(name)?0:name==='podman'?1:2};
  }).sort((a,b)=>a.rank-b.rank);
  const titles=t(['后端','策略','结果','实测平台','检查时间'],['Backend','Policy','Result','Platform tested','Checked at']);
  const table=checks.length?`<ul class="dx-checks">${checks.map(c=>c.li).join('')}</ul><details class="dx-evidence"><summary>${t('查看各后端的平台和检查时间','Platforms and check times by backend')}</summary><section class="ref-card ref-checks"><h3>${t('后端检查','Backend checks')}</h3><div class="ref-tablewrap"><table><thead><tr>${titles.map(k=>`<th scope="col">${k}</th>`).join('')}</tr></thead><tbody>${checks.map(c=>c.row).join('')}</tbody></table></div>${checks.map(c=>c.details).join('')}</section></details>`:
    `<p>${trust?.status==='not_applicable'?t('Index 将本版容器检查标为不适用。','Container checks are not applicable to this release.'):t('未提供本版逐后端检查记录。','No per-backend evidence for this version.')}</p>`;
  const declared=['test','exist'].map(key=>{
    const entries=smoke?.[key];
    if(!Array.isArray(entries)||!entries.length)return '';
    const title=key==='test'?t('声明的测试命令','Declared checks'):t('检查是否存在的程序','Required programs');
    return `<h3>${title} <small>smoke.${key} · ${entries.length}</small></h3><ol class="ao-${key}">${entries.map(name=>`<li><code data-smoke-${key}>${esc(name)}</code></li>`).join('')}</ol>`;
  }).join('');
  const sourceLink=/^[0-9a-f]{40}$/i.test(source?.commit)?link(repository_url+'/blob/'+source.commit+'/taffish.toml',t('查看本版 taffish.toml','View taffish.toml for this version'),' data-smoke-source'):'';
  const listing=declared?`<details class="ao-declarations" data-smoke-declarations><summary>${t('查看 smoke 声明与测试命令','Smoke declarations and test commands')}</summary><p>${t('以下是该版本声明的检查，不是执行日志。','Declared checks, not execution logs.')}</p>${declared}${sourceLink}</details>`:
    `<div class="ao-no-declarations"><p>${t('Index 未列出本版的 smoke.exist 或 smoke.test 条目。','No smoke.exist or smoke.test declarations in the Index.')}</p>${sourceLink}</div>`;
  return `<section class="ref-panel dx-tests" id="version-tests"><h2>${t('本版测试','Checks for this version')}</h2>${table}<p class="dx-note">${t('只反映这个版本的基础运行检查，不是所有平台、完整工作流或科学结果的验证。','Smoke checks do not validate every platform, workflow or scientific result.')}</p>${listing}</section>`;
}

function facts(v,t,dep){
  const {raw}=v, upstream=raw.upstream;
  const item=(key,value)=>value?`<div><dt>${key}</dt><dd>${value}</dd></div>`:'';
  const type=v=>v.kind==='flow'?t('流程','Flow'):t('工具','Tool');
  const upName=[upstream?.name,upstream?.version].filter(Boolean).join(' ');
  const upstreamLink=upName&&(link(upstream.release_url,upName)||esc(upName));
  const source=/^[0-9a-f]{40}$/i.test(raw.source?.commit)&&link(v.repository+'/tree/'+raw.source.commit,t('查看本版固定提交','View pinned commit'),' data-package-commit');
  const facts=item(t('类型','Type'),type(v))+item(t('发布日期','Published'),esc(v.updated?.slice(0,10)||noData(t)))+
    item(t('封装许可','Package license'),esc(raw.license||noData(t)))+item(t('分类','Categories'),esc(v.categories?.join(' · ')||noData(t)))+
    item(t('上游软件','Upstream'),upstreamLink)+item(t('封装源码','Package source'),source);
  const deps=Object.entries(raw.dependencies??{}).map(([name,ver])=>{
    const dest=dep(name,ver);
    const label=`<code>${esc(name)}</code> <span class="dep-pin">${esc(ver)}</span>`;
    return `<li data-dependency-command="${esc(name)}" data-dependency-version="${esc(ver)}">`+
      (dest?`<a data-dependency-kind="${esc(dest.kind)}" href="../../${dest.url.slice(5)}">${label}</a> <small class="dep-kind">${type(dest)}</small>`:label)+'</li>';
  });
  const depHTML=deps.length?`<div id="dependencies" class="dep-block"><dt>${t('TAFFISH 直接依赖','Direct TAFFISH dependencies')}</dt><dd><ul data-direct-dependencies>${deps.join('')}</ul></dd></div>`:
    item(t('TAFFISH 依赖','TAFFISH dependencies'),t('未声明','None declared'));
  const platforms=raw.platform||{},image=raw.container||{};
  const limitations=[['os',t('系统','OS')],['arch',t('架构','Arch')],['min_cpus','CPU'],['min_memory_mb',t('内存 (MB)','RAM (MB)')]]
    .filter(([k])=>Array.isArray(platforms[k])?platforms[k].length:platforms[k]!=null)
    .map(([k,label])=>label+': '+esc(String(platforms[k]))).join(' · ');
  const hashes=[['Digest',image.digest],...Object.entries(image.platform_digests??{})].filter(([,h])=>h);
  const env=item(t('启动命令','Launcher'),`<code>${esc(v.command)}</code>`)+
    (raw.container?.image?item(t('镜像','Image'),`<code>${esc(raw.container.image)}</code>`)+item(t('镜像平台','Image platforms'),esc(v.platform?.join(', ')||noData(t))):'')+
    (limitations?item(t('平台要求','Platform requirements'),limitations):'')+
    (hashes.length?item(t('镜像标识','Image identity'),`<details class="registry-backend"><summary>${t('查看摘要','View digests')}</summary>${hashes.map(([k,h])=>`<p>${esc(k)}<br><code>${esc(h)}</code></p>`).join('')}</details>`):'')+depHTML;
  const card=(label,body)=>`<section class="ref-card"><h3>${label}</h3><dl class="ref-facts">${body}</dl></section>`;
  return `<section class="ref-detail" id="details"><h2>${t('应用详情','App details')}</h2><div class="ref-grid">${card(t('版本与来源','Version and source'),facts)}${card(t('运行环境','Runtime'),env)}</div></section>${evidence(raw,t)}`;
}

function description(v,t){
  return v.summary?`<p data-version-summary lang="en">${esc(v.summary)}</p>`:
    `<p data-version-summary data-summary-missing>${t('此版本未提供简介。','No summary for this version.')}</p>`;
}

export {description, sources, facts, chips, order};
