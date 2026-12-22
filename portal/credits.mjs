import {esc} from './text.mjs';

const paper='TAFFISH: shell-native command-level reproducibility for bioinformatics';
const doi='https://doi.org/10.1093/bioinformatics/btag825';
const email='support@taffish.com';
const external=(href,text)=>`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
const contact=`<a href="mailto:${email}">${email}</a>`;
export const citation={'@type':'ScholarlyArticle',name:paper,url:doi,identifier:'10.1093/bioinformatics/btag825',
  datePublished:'2026',isPartOf:{'@type':'Periodical',name:'Bioinformatics'}};

export function footer(lang){
  const zh=lang==='zh',base='/'+lang+'/';
  return `<footer class="atlas-foot hub-foot">
<a href="${base}index.html">TAFFISH Hub</a>
<nav aria-label="${zh?'资料与联系':'Resources and contact'}">
<a href="${base}knowledge/">${zh?'复现指南':'Reproduction guide'}</a>
<a href="/llms.txt" lang="en">AI / Text</a>
<a href="${base}notices.html">${zh?'来源与许可':'Sources and notices'}</a>
${external(doi,zh?'论文 ↗':'Paper ↗')}${contact}</nav></footer>`;
}

export function notices(t,manifest,ref){
  const fixed=/^[a-f0-9]{40}$/.test(ref)?'https://github.com/taffish/taffish-index/blob/'+ref+'/index/':null;
  const link=(path,title)=>`<a href="${path}">${title}</a>`;
  const list=items=>'<ul>'+items.filter(Boolean).map(x=>'<li>'+x+'</li>').join('')+'</ul>';
  return `<div class="hub-notices"><h1>${t('来源与许可','Sources and notices')}</h1>
<p>${t('页面基于固定的 Index 提交。只有收录了本版 help-v1 的版本才提供结构化用法。命令是草稿，本站不执行命令。',
  'Pages use a pinned Index commit. Only versions with a matching help-v1 description have a structured guide. Commands are drafts; the Hub does not run them.')}</p>
<section><h2>${t('本次构建','This build')}</h2>
${list([link('/build-receipt.json',t('构建收据与摘要','Build receipt and checksums')),link('/versions.json',t('版本目录','Version directory')+' (JSON)'),
  fixed&&external(fixed+'index.json','Index · '+ref.slice(0,12)+' ↗'),fixed&&external(fixed+'reports/latest.json',t('索引检查报告','Index checks')+' ↗'),
  manifest&&external(manifest,t('参数库固定清单','Pinned Interface Catalog manifest')+' ↗')])}</section>
<section><h2>${t('许可与署名','Licenses and attribution')}</h2>
${list([link('/site-license.txt',t('网站源码','Website source')+' · Apache-2.0'),
  link('/content-license.txt',t('原创网站文本与文档','Original website text and documentation')+' · CC BY 4.0'),
  link('/index-license.txt',t('Index 数据','Index data')+' · CC0'),
  link('/catalog-license.txt',t('Interface Catalog 许可','Interface Catalog license')+' · Apache-2.0')])}
<p>${link('/assets/official/lucide-LICENSE.txt',t('Lucide 图标声明','Lucide icon notice'))} · ${t('各版描述、软件、示例报告及第三方材料请分别查看对应来源的许可和署名。','For individual descriptions, software, sample reports and third-party material, refer to the license and attribution at the corresponding source.')}</p></section>
<section><h2>${t('论文与联系','Paper and contact')}</h2>
<p lang="en">Kaiyuan Han et al. ${external(doi,paper)}. <i>Bioinformatics</i>. 2026;42(12):btag825.</p>
<p>${t('联系','Contact')}: ${contact}</p>
<p>${external('https://taffish.com/',t('官网','Website'))} · ${external('https://github.com/taffish','GitHub')} · ${external('https://github.com/taffish/taffish-docs',t('使用文档','Documentation'))}</p></section></div>`;
}
