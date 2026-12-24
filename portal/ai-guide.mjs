import {chrome} from './landings.mjs';
import {esc} from './text.mjs';

// Printable navigation: keep the details in the existing release and text books.
export function aiGuide({apps,leads,write}){
  const byLetter=new Map();
  for(const app of [...apps.keys()].sort()){
    const key=app[0].toUpperCase();
    if(!byLetter.has(key))byLetter.set(key,[]);
    byLetter.get(key).push(app);
  }
  const here=lang=>'/'+lang+'/ai/';
  for(const lang of ['en','zh']){
    const t=(zh,en)=>lang==='zh'?zh:en,base='/'+lang+'/';
    const title=t('AI 阅读入口','AI reference');
    const lead=t('选择应用和完整版本，核对用法、参数与来源。无需运行脚本，也无需安装 TAFFISH。',
      'Choose an App and an exact release to check usage, parameters and sources. No scripts or installation required.');
    const letters=[...byLetter].map(([letter,names])=>
      '<div><dt>'+esc(letter)+'</dt><dd>'+names.map(name=>
        '<a href="'+base+'apps/'+esc(name)+'/">'+esc(name)+'</a>').join(' ')+'</dd></div>').join('');
    const body=`<p class="eyebrow">TAFFISH Hub / ${t('资料索引','Reference')}</p><h1>${title}</h1>
      <p class="abstract">${lead}</p>
      <nav class="row"><a href="#apps">${t('按应用查版本','Find an App')}</a>
      <a href="${base}ai/tasks/">${t('按任务查找','Find by task')} · ${leads.length}</a>
      <a href="${base}tasks/">${t('用法词典','Usage dictionary')}</a>
      <a href="${base}flows/">${t('工作流','Flows')}</a>
      <a href="${base}knowledge/">${t('复现指南','Reproduction guide')}</a></nav>
      <section><h2>${t('读取结构化资料','Read structured data')}</h2>
      <p>${t('从应用目录选择完整包装版本（含 -rN）。按该版的 lookup 查命令，再按用法与参数链接读原文，核对修订和摘要。',
        'Select the exact version including -rN in the App directory. Follow its lookup to commands, uses and parameters. Match the revision and digest.')}</p>
      <p><code>/ai/{app}/index.json → versions[] → lookup</code></p>
      <p>${t('仅当对应版本明确标为 missing，才能确认本站缺少该版结构化指南。链接读取失败时状态未知。',
        'Only an exact release marked missing confirms a missing guide. An unreadable link leaves its status unknown.')}</p>
      <div class="row"><a href="/llms.txt">${t('命令与选项索引','Commands and options')} · llms.txt</a>
      <a href="/ai/index.json">${t('全库目录','All Apps')} · JSON</a>
      <a href="/build-receipt.json">${t('构建收据','Build receipt')}</a></div></section>
      <section id="apps"><h2>${t('应用与版本','Apps and releases')} · ${apps.size}</h2>
      <dl class="ai-list">${letters}</dl><a href="#content">${t('回到顶部','Back to top')} ↑</a></section>`;
    write(lang+'/ai/index.html',chrome(lang,null,null,title,lead,body,here));
    write(lang+'/ai/tasks/index.html',tasks(lang,t,leads));
  }
}

function tasks(lang,t,leads){
  const here=key=>'/'+key+'/ai/tasks/',base='/'+lang+'/';
  const title=t('按任务查找','Find by task');
  const lead=t('每项任务列出每个应用的一条匹配线索。用法来自对应版本的指南；仅简介匹配时，请再核对原版帮助。线索不代表所有版本或参数组合均适用。',
    'One match per App and task. Uses come from exact release guides. For metadata-only matches, check the original help. Verify the version and input combination.');
  const jump=leads.map(x=>'<a href="#'+esc(x.key)+'">'+esc(x[lang])+'</a>').join(' ');
  function group(level,label,rows){
    if(!rows.length)return '';
    const links=rows.map(({app,version,slug})=>{
      const key=esc(app+'/'+version);
      const sheet=slug?' → <a href="/ai/'+key+'/commands/'+esc(slug)+'.md">'+esc(slug)+'</a>':'';
      return '<span><a href="'+base+'apps/'+key+'/">'+esc(app+(slug?' '+version:''))+'</a>'+sheet+'</span>';
    });
    return '<p data-level="'+level+'"><b>'+label+' ('+links.length+')</b></p><div class="ai-hits">'+links.join(' ')+'</div>';
  }
  const sections=leads.map(x=>'<section id="'+esc(x.key)+'"><h2>'+esc(t(x.zh+' · '+x.en,x.en+' · '+x.zh))+'</h2>'+
    group('usage',t('用法线索 · 版本与命令','Matched uses · release and command'),x.usage)+
    group('metadata',t('仅简介或标签匹配','Metadata only'),x.metadata)+'</section>').join('');
  const body='<a href="'+base+'ai/">← '+t('AI 阅读入口','AI reference')+'</a><h1>'+title+'</h1><p class="abstract">'+lead+
    '</p><nav class="row">'+jump+'</nav>'+sections+'<a href="#content">'+t('回到顶部','Back to top')+' ↑</a>';
  return chrome(lang,null,null,title,lead,body,here);
}
