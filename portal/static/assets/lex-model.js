// The builder and the browser project the same facts. A text match is never
// evidence for a compatible input, and one version never borrows another's facts.
(function(root,create){
  if(typeof module!=='undefined'&&module.exports)module.exports=create();
  else root.HubLex=create();
})(globalThis,()=>{
  'use strict';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const link=(url,label)=>'<a href="'+esc(url)+'">'+esc(label)+'</a>';
  const collator=new Intl.Collator('en',{numeric:true});
  const compareVersion=(a,b)=>Number(b[3])-Number(a[3])||collator.compare(b[1],a[1]);
  const sourceNames={stdin:'输入流提示',use:'用法',parameter:'参数名称',result:'结果说明'};
  const resultNames={directory:'目录',file:'文件','side-effect':'其他副作用'};
  function comparisonFacts(h,fmt,lang='en'){
    const zh=lang==='zh',tr=(cn,en)=>zh?cn:en;
    const list=(keys,names)=>keys.map(k=>zh&&Object.hasOwn(names,k)?names[k]:k).join(tr('、',', '));
    const source=list(h.mentions[fmt]||[],sourceNames);
    const input=h.redirected?tr('由 CWL 文件供给','CWL file redirection'):
      (zh?({required:'需要外接',optional:'可选',unused:'不使用'}[h.stdin]||'未说明'):h.stdin);
    const output=list(h.results,resultNames)||tr('未列出','not listed');
    const effects=list(h.risks,{create:'新建',modify:'修改',overwrite:'新建或替换',delete:'删除'});
    const complete=h.riskCoverage==='complete';
    const risks=effects?(effects+(!complete?tr(' 等，未核全','; incomplete'):''))
      :complete?tr('未列出原生写入','no native writes listed'):tr('未核清','unknown');
    const scope=h.scope==='closed'?tr('已列全适用项','closed'):h.scope==='open'?tr('可能不全','open'):tr('未声明','unspecified');
    const basis=h.references?tr(h.references+' 条依据引用',h.references+' source ref'+(h.references===1?'':'s')):tr('未列依据','no references listed');
    return {source,input,output:output+(h.conditional?tr('（有条件项）',' (conditional routes)'):''),risks,scope,basis};
  }
  // Keep the packed index small. It references existing title/route shards by ID.
  function pack(h){
    return [h.mentions,h.actions,h.stdin,h.results,+h.redirected,+h.conditional,h.risks,h.riskCoverage,h.scope,h.references];
  }
  function unpack([mentions,actions,stdin,results,redirected,conditional,risks,riskCoverage,scope,references]){
    return {mentions,actions,stdin,results,redirected,conditional,risks,riskCoverage,scope,references};
  }
  function select(data,versions,filters,ids=null,selected=null,compare=false){
    const allowed=selected&&new Set(selected),order=ids&&new Map(ids.map((id,i)=>[id,i]));
    const inScope=versions.map(([app,version],i)=>(!allowed||allowed.has(i))&&
      (!filters.app||filters.app===app)&&(!filters.version||filters.version===version)&&
      (!filters.kind||filters.kind===data.editions[i]?.kind));
    const eligible=data.facts.map(([mentions,actions,stdin,results,redir])=>
      (!filters.format||Object.hasOwn(mentions,filters.format))&&
      (!filters.task||actions.includes(filters.task))&&(!filters.stdin||filters.stdin===(redir?'redirected':stdin))&&
      (!filters.result||results.includes(filters.result)));
    const groups=new Map();
    for(const row of data.rows){
      const [id,v,family,fact]=row;
      if(!inScope[v]||!eligible[fact]||(order&&!order.has(id)))continue;
      const key=compare?row:family;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(row);
    }
    const use=[...groups.values()];
    for(const group of use)group.sort((a,b)=>compareVersion(versions[a[1]],versions[b[1]]));
    if(order){
      const rank=group=>Math.min(...group.map(([id])=>order.get(id)));
      use.sort((a,b)=>rank(a)-rank(b));
    }
    // Commands and parameters have no task-level flow or result semantics.
    // Show direct reference hits separately; never impute these filters to them.
    const direct=[];
    if(order&&!filters.task&&!filters.format&&!filters.result&&!filters.stdin){
      for(const id of ids){
        const code=data.references[id];
        if(!code)continue;
        const hits=data.sets[code-1].filter(i=>inScope[i]).sort((a,b)=>compareVersion(versions[a],versions[b]));
        if(hits.length)direct.push([id,hits]);
      }
    }
    return {use,direct};
  }
  function listing(group,{versions,record,data,lang,url,format,compare=false,guide=false,notes,explain}){
    const cn=lang==='zh',t=(a,b)=>cn?a:b;
    const [[id,index,,f],...rest]=group;
    const r=record(id),[app,version]=versions[index],h=unpack(data.facts[f]);
    const {kind,profile,status,revision}=data.editions[index];
    const {source,input,output,risks,scope,basis}=comparisonFacts(h,format,lang);
    const origin=status==='package'?t('随包','Bundled'):status==='catalog'?t('参数库','Catalog'):'';
    const type=kind==='flow'?t('工作流','Flow'):t('工具','Tool');
    const more=rest.length?'<details><summary>'+t('其他匹配版本','Other matching versions')+' ('+rest.length+')</summary>'+
      rest.map(([other,v])=>link(url(v,record(other)[1]),versions[v][1])).join(' · ')+'</details>':'';
    const note=[source?esc(format.toUpperCase()+t(' 见于：', ' in: ')+source):'',
      esc(explain?.(notes?.get(id),cn)||'')].filter(Boolean).join(' · ');
    const fact=(label,text)=>'<div><dt>'+label+'</dt><dd>'+esc(text)+'</dd></div>';
    const metadata=['#'+r[2]+' / '+r[3],basis,profile,revision?'rev '+revision:''].filter(Boolean);
    const detail=compare?'<dl class="task-facts">'+fact(t('标准输入','stdin'),input)+fact(t('可能的结果','Possible results'),output)+
      fact(t('入口写入风险','Entry write risks'),risks)+fact(t('参数范围','Input scope'),scope)+'</dl>'+
      '<details><summary>'+t('来源与依据','Source and evidence')+'</summary>'+esc(metadata.join(' · '))+
      (guide?' · '+link('/ai/'+app+'/'+version+'/index.md',t('本版原文导读','Version guide')):'')+'</details>':
      '<small>'+esc(t('标准输入：','stdin: ')+input+'　'+t('可能的结果：','Possible results: ')+output)+'</small>'+more;
    return '<li>'+link(url(index,r[1]),r[cn?4:5])+'<div class="lx-id"><code>'+esc(app+' '+version)+
      '</code><span>'+type+'</span><span>'+t('入口 ','Entry ')+'<code>'+esc('#'+r[2])+'</code></span>'+(origin?'<span>'+origin+'</span>':'')+(note?'<span>'+note+'</span>':'')+'</div>'+detail+'</li>';
  }
  return {compareVersion,comparisonFacts,pack,unpack,select,listing,esc,link};
});
