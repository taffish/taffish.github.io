import {chrome} from './landings.mjs';
import {esc} from './text.mjs';
import {block} from '../ai/text.mjs';
import {methods} from './methods.mjs';
import {replay} from './replay.mjs';
import {sha} from '../common.mjs';

const review=(m,lang)=>m.review.date+' · '+m.review.reviewer+' · r'+m.review.revision+' · '+
  (lang==='zh'?'工程复核，未做独立科学评审':'Engineering review, no independent scientific review');
const here=(lang,id)=>'/'+lang+'/knowledge/'+(id?id+'/':'');
const data=id=>'data/knowledge/'+id+'.json';
function readable(m,e,digest){
  return ['# '+m.title.en,'[All criteria](index.md) · [Replay data](../../'+data(m.id)+')',
    review(m,'en'),'Synthetic cases only. No App run. A match is limited to the stated criterion.',
    'When to use: '+m.use.en,'Rule: '+m.rule.en,'Limits: '+m.limit.en,
    'Source: '+m.source.title+' · '+m.source.url+' · '+m.source.scope.en,
    'Evidence SHA-256: '+digest,'Reference (JSON):',block(JSON.stringify(e.reference)),
    ...e.trials.map(t=>'## '+t.label.en+' · '+t.result.verdict+'\n'+
      block('Candidate: '+JSON.stringify(t.sample)+'\nExpected: '+t.expected+'\nObserved: '+JSON.stringify(t.result)))].join('\n\n')+'\n';
}
function contents(items,lang){
  const t=(zh,en)=>lang==='zh'?zh:en;
  const title=t('复现指南','Reproduction guide');
  const lead=t('先约定怎样算一致，再比较结果。','Define what counts as a match before comparing results.');
  const cards=items.map(({m},i)=>'<li><a href="'+here(lang,m.id)+'"><span>0'+(i+1)+'</span><div><strong>'+
    esc(m.title[lang])+'</strong><p>'+esc(m.summary[lang])+'</p></div><b aria-hidden="true">→</b></a></li>');
  const body='<p class="eyebrow">TAFFISH Hub / '+t('方法与案例','Methods and cases')+'</p><h1>'+title+
    '</h1><p class="abstract">'+lead+'</p><ol class="criteria">'+cards.join('')+'</ol>'+
    '<section><h2>'+t('回到你的项目','For your project')+'</h2><p>'+
    t('已有分析先保留原方法、版本与环境。替换工具前，记下原因和可能的差异，先达成一致。','Keep the original method, release and environment. Agree on changes and record why they matter.')+
    '</p><p>'+t('在具体版本的复现记录中下载空白模板，把真实输入、参数和结果留在本地。这里的案例只检验比较规则。','Download a worksheet from a release page. Keep actual inputs, settings and results local. These cases test comparison rules only.')+
    '</p><div class="row"><a href="/'+lang+'/tasks/">'+t('按任务比较用法','Compare by task')+'</a><a href="/'+lang+'/browse/">'+
    t('按应用查版本','Browse applications')+'</a><a href="/ai/knowledge/index.md">AI / Text</a></div></section>';
  return chrome(lang,null,null,title,lead,body,l=>here(l));
}

function display(t,kind,trial){
  const r=trial.result;
  if(kind==='identity')return r.changed.length?t('不一致：','Changed: ')+r.changed.join(', '):
    r.missing.length?t('待补：','Missing: ')+r.missing.join(', '):t('所核四项相同','All four fields match');
  if(kind==='bytes')return r.reference.bytes+' → '+r.observed.bytes+' B · SHA-256 '+
    (r.reference.sha256===r.observed.sha256?t('相同','same'):t('不同','changed'));
  if(!r.rows)return t('列定义不符，暂停比较','Schema mismatch; comparison paused');
  return r.rows.map(x=>x.row.replace('\t',' · ')+t(' 出现次数：',' occurrences: ')+x.reference+' → '+x.observed).join('\n');
}

function article({m,e,digest},items,lang){
  const t=(zh,en)=>lang==='zh'?zh:en;
  const key=m.id,title=m.title[lang],sub=m.summary[lang];
  const label={match:t('符合','Match'),different:t('不同','Different'),unknown:t('待核','Unknown')};
  const body='<p class="eyebrow"><a href="'+here(lang)+'">← '+t('复现指南','Reproduction guide')+'</a></p>'+
    '<h1>'+esc(title)+'</h1><p class="abstract">'+esc(sub)+'</p><dl class="decision">'+
    [['use',t('何时用','When to use')],['rule',t('判断依据','Rule')],['limit',t('边界','Limits')]].map(([k,name])=>
      '<div><dt>'+name+'</dt><dd>'+esc(m[k][lang])+'</dd></div>').join('')+'</dl>'+
    '<section class="replay"><h2>'+t('对照实验','Comparison')+'</h2><p>'+
    t('合成示例，未执行 App。标签显示「预期 → 构建时实测」。','Synthetic cases, no App run. Labels show expected → observed verdicts.')+
    '</p><ol>'+e.trials.map(trial=>'<li data-trial="'+trial.key+'"><div><strong>'+esc(trial.label[lang])+'</strong>'+
      '<pre>'+esc(display(t,key,trial))+'</pre></div><span class="verdict '+trial.expected+'">'+
      label[trial.expected]+' → '+label[trial.result.verdict]+'</span></li>').join('')+
    '</ol><details><summary>'+t('查看原始输入与逐项记录','See inputs and observations')+'</summary><pre>'+
    esc(JSON.stringify({reference:e.reference,trials:e.trials.map(({label,...x})=>x)},null,2))+'</pre></details></section>'+
    '<h2>'+t('依据与复核','Source and review')+'</h2><p><a target="_blank" rel="noopener noreferrer" href="'+esc(m.source.url)+'">'+
    esc(m.source.title)+' ↗</a> · '+esc(m.source.scope[lang])+'</p><p><small>'+esc(review(m,lang))+'</small></p>'+
    '<div class="row"><a href="/'+data(key)+'">'+t('对照数据','Evidence')+' · JSON</a><a href="/ai/knowledge/'+key+'.md">AI / Text</a></div>'+
    '<small>SHA-256 · <code>'+digest+'</code></small><div class="row">'+items.filter(x=>x.m.id!==key).map(x=>
      '<a href="'+here(lang,x.m.id)+'">'+esc(x.m.title[lang])+'</a>').join('')+'</div>';
  return chrome(lang,null,null,title,sub,body,l=>here(l,key));
}

export function knowledge(write){
  const items=replay(methods).map(e=>{
    const m=methods.find(x=>x.id===e.id);
    const content=JSON.stringify(e,null,2)+'\n',digest=sha(content);
    write(data(e.id),content);
    write('ai/knowledge/'+e.id+'.md',readable(m,e,digest));
    return {m,e,digest};
  });
  write('ai/knowledge/index.md',['# Reproduction guide','[Start](../../llms.txt)',
    'Agree on the acceptance rule first. Preserve the original method; substitutions need approval. Synthetic comparisons, not evidence of a scientific run.',
    ...items.map(({m})=>'- ['+m.title.en+']('+m.id+'.md) '+m.summary.en)].join('\n\n')+'\n');
  for(const lang of ['zh','en']){
    write(lang+'/knowledge/index.html',contents(items,lang));
    for(const x of items)write(lang+'/knowledge/'+x.m.id+'/index.html',article(x,items,lang),x.m.review.date);
  }
  return {methods:items.length,synthetic_cases:items.reduce((n,x)=>n+x.e.trials.length,0)};
}
