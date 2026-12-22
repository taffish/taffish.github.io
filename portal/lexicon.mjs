import assert from 'node:assert/strict';
import {directoryHead,directoryTools,directoryNavigation} from './directory-kit.mjs';
import model from './static/assets/lex-model.js';
const {esc,link,listing,pack,compareVersion}=model;
const num=n=>n.toLocaleString('en-US');
function add(map,key,row){
  if(!map.has(key))map.set(key,[]);
  map.get(key).push(row);
}
function intern(map,key){
  if(!map.has(key))map.set(key,map.size);
  return map.get(key);
}
function toolstrip(t,root){
  const control=(key,label,choices=[])=>'<label>'+label+'<select name="'+key+'"><option value="">'+t('全部','All')+'</option>'+
    choices.map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v)+'</option>').join('')+'</select></label>';
  const filters=control('app',t('应用','App'))+control('version',t('版本','Version'))+
    control('kind',t('类型','Type'),[['tool',t('工具','Tool')],['flow',t('工作流','Flow')]])+
    control('format',t('提及格式','Format mentioned'))+
    control('stdin',t('标准输入','Standard input'),[['required',t('需要外接','Required')],['optional',t('可选','Optional')],
      ['unused',t('不使用','Unused')],['redirected',t('文件重定向','File redirection')],['?',t('未说明','Unspecified')]])+
    control('result',t('可能的结果','Possible result'));
  const tasks=t('按任务','By task');
  return directoryTools(t,{key:'view',id:'lex-filters',filters,facet:t('浏览方式','Browse by'),firstLabel:tasks,
    search:root?t('搜索全部用法、命令和参数','Search all uses, commands and parameters'):t('搜索本分类的全部页面','Search all pages in this category'),
    placeholder:root?t('任务、格式、命令或参数','e.g. FASTQ statistics'):t('搜索本分类全部用法','Search this category'),
    options:root?[['tasks',tasks],['formats',t('按格式','By format')],['apps',t('按应用','By app')]]:[],
    actions:'<span class="lx-counter" role="status" aria-live="polite"></span>',
    status:'<span data-summary></span>'});
}
function frame(t,{title,description,metrics,crumbs='',app='',format='',task='',compare,body}){
  return '<div class="p-portal dk lx" data-lexicon data-app="'+esc(app)+'" data-format="'+esc(format)+'" data-task="'+esc(task)+'"'+
    (compare?' data-guide':'')+'>'+crumbs+directoryHead(t,{title,description,metrics,kicker:'USAGE'})+toolstrip(t,!crumbs)+
    '<div data-matches hidden></div><div data-static>'+body+'</div></div>';
}
const notes={
  statistics:['计算数量、汇总指标或查看分布。','Count records, summarize metrics or inspect distributions.'],
  filter:['按条件选出记录或提取指定内容。','Select matching records or extract part of a dataset.'],
  convert:['查找格式之间的转换方法。','Find ways to convert data between formats.'],
  check:['检查文件、验证数据或评估质量。','Inspect files, validate data or assess quality.']
};
const wrap=(template,title,body)=>template
  .replace(/<title>.*?<\/title>/,()=>'<title>'+esc(title)+' · TAFFISH Hub</title>')
  .replace('<main id="content"></main>',()=>'<main id="content">'+body+'</main>');

export function taskLists({seed,save,versions,records,tagged,editions,compare,facets,indexedPath,apps:inventory}){
  const byRoute=new Map(),byApp=new Map(),topics=new Map();
  const data={rows:[],editions,sets:[],references:[],facts:[],formats:[],results:[]};
  const families=new Map(),facts=new Map(),sets=new Map(),results=new Set();
  for(const [id,r] of records.entries()){
    if(r[0]==='command'||r[0]==='parameter'){
      const k=intern(sets,JSON.stringify(r[6]));
      data.sets[k]=r[6];
      data.references[id]=k+1;
    }
    if(r[0]!=='usage')continue;
    for(const v of r[6]){
      const path=indexedPath(versions[v],r[1]);
      assert(!byRoute.has(path),path);
      byRoute.set(path,[id,v,intern(families,JSON.stringify([versions[v][0],r[1],r[4],r[5]]))]);
    }
  }
  // Preserve declaration order inside an App, independent of translation length.
  for(const [url,h] of tagged){
    const entry=byRoute.get(url);
    assert(entry,url);
    const fields=pack(h),fact=intern(facts,JSON.stringify(fields)),row=[...entry,fact];
    data.facts[fact]=fields;
    for(const result of h.results)results.add(result);
    data.rows.push(row);
    add(byApp,versions[row[1]][0],row);
    for(const fmt of h.formats){
      add(topics,fmt,row);
      for(const action of h.actions)add(topics,fmt+'/'+action,row);
    }
  }
  assert.equal(data.rows.length,byRoute.size);
  data.results=[...results].sort();
  const active=data.formats=[...topics.keys()].filter(k=>!k.includes('/')).sort();
  const apps=[...byApp].sort(([a],[b])=>a.localeCompare(b,'en'));
  const count=(rows,key=2)=>new Set(rows.map(r=>r[key])).size;
  const usageCounts=new Map(apps.map(([app,list])=>[app,count(list)]));
  const fmtName=k=>k.toUpperCase();
  const versionOrder=(a,b)=>compareVersion(versions[a[1]],versions[b[1]]);
  const collator=new Intl.Collator('en',{numeric:true});
  for(const lang of ['en','zh']){
    const cn=lang==='zh',t=(a,b)=>cn?a:b;
    const dictionary=t('用法词典','Usage dictionary');
    const head=(key,label,body)=>'<section data-section="'+key+'"><h2>'+label+'</h2>'+body+'</section>';
    const actions=facets.map(([key,zh,en])=>{
      const formats=active.filter(f=>topics.has(f+'/'+key));
      if(!formats.length)return '';
      const choices=formats.map(f=>link('topics/'+f+'/'+key+'/index.html',fmtName(f))).join('');
      return '<details id="topic-'+key+'"><summary><span><b>'+t(zh,en)+'</b><span>'+t(...notes[key])+'</span></span><small>'+
        formats.length+t(' 种格式',' formats')+'</small></summary><div><button type="button" data-action="'+key+'" hidden>'+
        t('查看全部相关用法','All related uses')+'</button>'+choices+'</div></details>';
    }).join('');
    const groupName=t('用法组','Usage groups'),versionsLabel=t('版本','Versions'),recordsLabel=t('用法条目','Usage entries');
    const countText=rows=>{
      const n=count(rows),v=count(rows,1);
      return num(n)+t(' 组',n===1?' group':' groups')+' · '+num(v)+t(' 版',v===1?' version':' versions');
    };
    const tiles=(slug,name,rows)=>'<li><a href="'+esc(slug)+'/index.html"><b>'+esc(name)+'</b><small>'+countText(rows)+'</small></a></li>';
    const formats=active.map(k=>tiles('topics/'+k,fmtName(k),topics.get(k))).join('');
    const entries=apps.map(([app])=>{
      const {name,counts}=directoryNavigation(t,inventory.get(app),usageCounts.get(app));
      return '<li data-app="'+esc(app)+'">'+name+counts+'</li>';
    }).join('');
    const catalog=lang+'/tasks/index.html';
    const intro=t('按任务和格式查用法，或搜索命令和参数。','Compare uses by task and format, or search commands and parameters.');
    const caution=t('格式可能出现在用法、参数或结果中，不一定是输入。','A format can occur in a use, parameter or result. It is not necessarily an input.');
    const counted=t('用法条目按版本计数。应用、入口、用法标识和名称都相同的条目合为一组。','Each version counts separately. Matching titles under the same app, command and usage key form a group.');
    const fallback=t('暂无任务分类，请按应用查看或直接搜索。','No task groups yet. Browse by app or try a search.');
    const home=head('tasks',t('按任务','By task'),'<div class="task-choices">'+(actions||fallback)+'</div>')+
      head('formats',t('按格式','By format'),'<ul class="lx-grid">'+formats+'</ul>')+
      head('apps',t('按应用','By app'),'<ul class="lookup-apps">'+entries+'</ul>')+
      '<p class="lx-notes">'+caution+' '+counted+'</p>';
    save(catalog,wrap(seed(catalog),dictionary,frame(t,{title:dictionary,description:intro,compare,
      metrics:[[apps.length,t('应用','Apps')],[data.rows.length,recordsLabel]],body:home})));

    const basic=seed(lang+'/tasks/page.html'),deep=seed(lang+'/tasks/deep.html');
    function render(app,format,task,items){
      const key=task?.[0]||'',subject=app||fmtName(format);
      const dir='tasks/'+(app?'by-app/'+app:'topics/'+format+(key?'/'+key:''));
      const rel=key?'../../../../':'../../../';
      const groupMap=new Map();
      for(const row of items)add(groupMap,key?row:row[2],row);
      const groups=[...groupMap.values()];
      for(const group of groups)group.sort(versionOrder);
      groups.sort(([a],[b])=>collator.compare(versions[a[1]][0],versions[b[1]][0])||
        Number(versions[b[1]][3])-Number(versions[a[1]][3])||(key&&a[2]===b[2]?versionOrder(a,b):0));
      const title=subject+(key?' · '+t(task[1],task[2]):'');
      const parts=[link(rel+'tasks/index.html',dictionary)];
      if(key)parts.push(link('../index.html',subject));
      const crumbs='<nav class="lx-crumbs">'+parts.join(' / ')+'</nav>';
      const narrow=format&&!key?facets.filter(([k])=>topics.has(format+'/'+k)).map(([k,zh,en])=>
        link(k+'/index.html',t(zh,en))).join(''):'';
      const description=key?t('逐版本对照标准输入、可能的结果和写入风险。不同用法不一定等价。',
        'Compare streams, possible results and write risks by version. Uses may differ.'):
        app?t('按入口浏览用法，打开条目查看对应版本的示例和参数。','Open a use to see examples and parameters for that exact version.'):caution;
      const extra=key?'<aside class="lx-notes">'+caution+' '+
        t('风险按入口列出，不表示一定触发。依据引用不等于实测。','Entry risks may not apply. References are not execution results.')+
        (compare?' '+link('/ai/compare/'+format+'-'+key+'.md',t('英文纯文本对照','Plain text comparison')):'')+'</aside>':
        narrow?'<nav class="lx-narrow">'+t('按任务对照','Compare by task')+narrow+'</nav>':'';
      const metrics=key?[[new Set(items.map(r=>versions[r[1]][0])).size,t('应用','Apps')],[items.length,recordsLabel]]:
        [[groups.length,groupName],[count(items,1),versionsLabel]];
      const pages=Math.ceil(groups.length/50),file=i=>i===1?'index.html':'page-'+i+'.html';
      for(let n=1;n<=pages;n++){
        const page=file(n);
        const nav=(n>1?'<a rel="prev" href="'+file(n-1)+'">'+t('上一页','Previous')+'</a>':'')+
          (pages>1?'<span>'+n+' / '+pages+'</span>':'')+
          (n<pages?'<a rel="next" href="'+file(n+1)+'">'+t('下一页','Next')+'</a>':'');
        const list=groups.slice((n-1)*50,n*50).map(group=>listing(group,{
          versions,data,record:id=>records[id],lang,format,compare:!!key,guide:compare,url:(i,r)=>rel+indexedPath(versions[i],r)
        })).join('');
        const body=extra+'<ul class="lookup-list">'+list+'</ul>'+
          (nav?'<nav class="lookup-pager">'+nav+'</nav>':'')+(!key?'<p class="lx-notes">'+counted+'</p>':'');
        const seedPage=(key?deep:basic).replaceAll(key?'tasks/deep.html':'tasks/page.html',dir+'/'+page)
          .replaceAll('href="index.html"','href="'+page+'"');
        save(lang+'/'+dir+'/'+page,wrap(seedPage,title,frame(t,{title,description,crumbs,app,format,task:key,metrics,compare,body})));
      }
    }
    for(const [app,list] of apps)render(app,'',null,list);
    for(const [name,items] of topics){
      const [format,key]=name.split('/');
      render('',format,facets.find(f=>f[0]===key),items);
    }
  }
  return {count:active.length,data,usageCounts};
}
