import {esc} from './text.mjs';
import {block,plain,size,CAP} from '../ai/text.mjs';
import {typed} from '../runtime/v1/shared.mjs';

// Edition-wide observations, not an evaluation of a user's selected branch.
// Only the formal profile provides these semantics. Keep unknowns distinct.
function signals(commands){
  const resources=new Set(),effects=new Set(),access=new Set(),gaps=new Set();
  function resource(t){
    const type=typed(t);
    if(type?.type==='array')resource(type.items);
    if(type?.type==='record')for(const field of type.fields)resource(field.type);
    if(['File','Directory'].includes(type?.type))resources.add(type.type);
  }
  let internal=0,required=0,optional=0,open=0,unknown=0;
  for(const {p,uses} of commands){
    for(const input of p.inputs??[])resource(input.type);
    if(p.stdin)internal++;
    for(const e of p['taffish:form']?.effects??[])effects.add(e.kind);
    for(const g of p['taffish:coverage']?.gaps??[])gaps.add(g.area+'/'+g.impact);
    for(const {s} of uses){
      if(s.context?.stdin==='required')required++;
      if(s.context?.stdin==='optional')optional++;
      if(s.inputScope==='open')open++;
      if(!s.interaction)unknown++;
      for(const key of s.interaction?.requires??[])access.add(key);
    }
  }
  return {resources,effects,access,gaps,internal,required,optional,open,unknown};
}

function notes(lang,{v,item,commands=[]}){
  const t=(zh,en)=>lang==='zh'?zh:en,unknown=t('未提供','not listed');
  const raw=v.raw,c=raw.container;
  const facts=[],add=(zh,en,value)=>facts.push([t(zh,en),plain(value||unknown)]);
  add('包装版本','Package',v.app+' '+v.version);
  add('来源','Source',v.repository+' @ '+item.source_commit);
  if(raw.upstream?.version)add('上游版本','Upstream version',raw.upstream.version);
  if(item.status==='missing'){
    add('用法资料','Guide',t('此构建缺少本版描述，查本版原始帮助。','Missing in this build. Check this release’s own help.'));
  }else if(item.status==='unknown'||item.status==='conflict'){
    add('用法资料','Guide',item.status==='unknown'?t('尚未核实','Not verified'):t('来源冲突','Conflicting sources'));
  }else{
    const m=v.manifest;
    const source=item.status==='package'?t('随包','Bundled'):item.status;
    add('用法资料','Guide',[source,item.profile??m?.profile,'rev '+(item.revision??m?.description_revision??unknown)].filter(Boolean).join(' · '));
    add('原文 SHA-256','CWL SHA-256',item.sha256);
  }
  if(c?.image){
    add('镜像','Image',c.image);
    add('镜像摘要','Image digest',c.digest);
    if(v.platform?.length)add('镜像平台','Image platforms',v.platform.join(' · '));
  }
  const deps=Object.entries(raw.dependencies??{});
  if(deps.length)add('直接依赖','Direct dependencies',
    deps.map(([k,version])=>k+' '+(version||t('未固定','unpinned'))).join(' · '));
  const backends=Object.entries(raw.smoke?.backend_results??{});
  if(backends.length)add('Index 冒烟检查','Index smoke',backends.map(([k,b])=>{
    const pinned=item.source_commit&&c?.digest&&b?.source_commit===item.source_commit&&b.image_digest===c.digest;
    return k+' '+(pinned?[b.platform||unknown,b.status||unknown].join(' '):t('身份未核实','identity unverified'));
  }).join(' · '));
  const checks=[
    t('核对本机安装、实际后端及其版本、平台与依赖；如使用镜像，记录该平台的实际镜像摘要。',
      'Check the installation, actual backend and version, platform and dependencies. Record the resolved platform image digest if used.'),
    t('保存输入摘要、参考资料与数据库版本、实际参数和省略默认；适用时记录随机种子与线程数。',
      'Save input hashes, references, database versions, actual arguments and implicit defaults; include seed and threads if relevant.'),
    t('先定输出、单位和比较规则（顺序、重复、容差），再记录实测结果与差异。',
      'Define outputs, units and comparison rules (order, duplicates, tolerances) first. Record observations and differences.')
  ];
  if(item.profile==='help-v1'&&commands.length){
    const a=signals(commands);
    if(a.resources.size)add('输入资源类型','Input resource types',[...a.resources].join(', '));
    if(a.internal)add('文件重定向','File redirection',t(a.internal+' 个入口用文件供给 stdin','Entries with file-backed stdin: '+a.internal));
    if(a.required||a.optional)add('外部 stdin','External stdin',
      t('必需 '+a.required+' 种用法，可选 '+a.optional+' 种用法','Uses: '+a.required+' required · '+a.optional+' optional'));
    if(a.access.size||a.unknown)add('交互条件','Interaction',[...a.access,a.unknown?t(a.unknown+' 种用法未声明','Uses with unspecified interaction: '+a.unknown):null].filter(Boolean).join(' · '));
    if(a.effects.size)add('可能的变更','Possible changes',[...a.effects].join(', '));
    if(a.open)add('参数范围开放','Uses with open scope',a.open);
    if(a.gaps.size)add('待核维度及影响','Gaps and impact',[...a.gaps].join(' · '));
    checks.unshift(t('按选定用法核实资源与流的实际连接、结果去向和写入风险；示意名不是可用路径。',
      'Check resource mappings, stream connections, destinations and write risks for the chosen use. Hints are not real paths.'));
  }else if(item.status!=='missing'){
    checks.unshift(t('未按正式用法汇总条件。请核对本版帮助。','No formal use summary. Check this release’s own help.'));
  }
  return {facts,checks,
    heading:t('复现记录','Reproduction notes'),
    scope:t('以下为本版汇总，不是某次运行的要求。未列出不等于没有；冒烟检查不证明本机可用或结果一致。',
      'Release summary, not requirements for a single run. Unlisted does not mean absent. Smoke checks do not prove local availability or matching results.'),
    label:t('请在本地项目中补记，不要上传私有数据。','Complete these notes in your local project. Keep private data offline.')};
}

export function repeatSection(lang,r){
  const {heading,scope,label,facts,checks}=notes(lang,r);
  return '<section id="reproduce"><h2>'+heading+'</h2><p>'+scope+'</p><dl class="repeat-facts">'+
    facts.map(([k,v])=>'<div><dt>'+k+'</dt><dd><code>'+esc(v)+'</code></dd></div>').join('')+
    '</dl><p><strong>'+label+'</strong></p><ul>'+checks.map(x=>'<li>'+x+'</li>').join('')+'</ul></section>';
}

export function repeatGuide(r){
  const {heading,scope,label,facts,checks}=notes('en',r);
  const header='# '+heading+'\n\n[Version guide](index.md) · [App directory](../index.json)\n\n'+scope+'\n';
  const footer='\n'+label+'\n\n'+checks.map(x=>'- '+x).join('\n')+'\n';
  // Never truncate a version, hash or dependency silently.
  const rows=facts.map(([k,v])=>k+': '+v);
  const guide=header+block(rows.join('\n'))+footer;
  if(size(guide)<=CAP)return guide;
  return header+block(size(rows[0])<1024?rows[0]:'See the linked version guide.')+
    '\nDetails exceed the reading limit. Check this version in the App directory and the original sources.\n'+footer;
}
