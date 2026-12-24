import assert from 'node:assert/strict';
import {esc} from './text.mjs';
import {footer,citation} from './credits.mjs';

export const publicSite='https://taffish.github.io';
const readable=s=>s.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"')
  .replaceAll('&#x27;',"'").replaceAll('&#39;',"'").replaceAll('&amp;','&').replace(/\s+/g,' ').trim();
const safeJSON=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
export const canonical=p=>publicSite+'/'+p.replace(/index\.html$/,'');

// A version page also shows the number of releases and its default status.
// Only release-backed editions have a dated source for all these facts.
function releaseDate(rows){
  if(rows.some(({v})=>v.example_reports?.length||
    !['package','missing'].includes(v.bindingStatus)||!validDate(v.updated)))return;
  return rows.map(({v})=>v.updated).sort().at(-1);
}
const validDate=s=>/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\dZ)?$/.test(s)&&
  Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,s.length===10?10:19)===s.slice(0,19);

// The same case can be produced by a workflow and assembled by a separate
// report Flow. Mention the document once, without implying a test result.
function mentions(rows,lang){
  const documents=new Map();
  for(const {v} of rows)for(const r of v.example_reports??[]){
    if(!documents.has(r.url))documents.set(r.url,{
      '@type':'Report',name:r[lang],url:r.url,encodingFormat:'text/html',mentions:[]
    });
    documents.get(r.url).mentions.push({'@type':'SoftwareApplication',name:v.app,
      softwareVersion:v.version,url:publicSite+'/'+lang+'/apps/'+v.app+'/'+v.version+'/'});
  }
  return [...documents.values()];
}

// Emit semantic heads from the same tree as the visible directory. The
// parameterised shell represents many different Apps, never a canonical App.
export function discovery({apps,write,mode}){
  const local=mode!=='github',urls=new Map();
  function html(path,input,modified){
    const lang=path.startsWith('zh/')?'zh':'en',zh=lang==='zh';
    const label=zh?'zh-CN':'en',page=path.replace(/^(en|zh)\//,'');
    const loc=canonical(lang+'/'+page),en=canonical('en/'+page),cn=canonical('zh/'+page);
    const duplicate=!path.startsWith(lang+'/'),shell=page==='app.html';
    let body=String(input);
    const title=readable(body.match(/<title>([^<]+)<\/title>/i)?.[1]||'');
    assert(title,'Missing title: '+path);
    const summary=body.match(/<meta name="description" content="([^"]*)"\s*\/?>/i);
    const dictionary=page.startsWith('tasks/')&&body.match(/<p class="p-sub">([^<]+)<\/p>/);
    const desc=summary?readable(summary[1]):dictionary?title+' · '+readable(dictionary[1]):zh?
      title+'：按任务查找生物信息学工具与工作流，核对收录版本、安装方式、用法与验证记录。':
      title+': discover bioinformatics tools and workflows by task. Check releases, installation, usage and test evidence.';
    const tags=['<link rel="stylesheet" href="/assets/credits.css">'];
    if(shell||page==='flows/index.html'||body.includes('data-example-report='))
      tags.push('<link rel="stylesheet" href="/assets/flow-reports.css">');
    if(local||shell)tags.push('<meta name="robots" content="noindex,follow">');
    tags.push('<meta name="description" content="'+esc(desc)+'">');
    if(!shell){
      if(page==='index.html'||page==='ai/index.html')
        tags.push('<link rel="describedby" href="/llms.txt">');
      tags.push('<link rel="canonical" href="'+loc+'">');
      for(const [key,url] of [['en',en],['zh-CN',cn],['x-default',en]])
        tags.push('<link rel="alternate" hreflang="'+key+'" href="'+url+'">');
      for(const [name,value] of Object.entries({title,description:desc,type:'website',url:loc,
        locale:zh?'zh_CN':'en_US',image:publicSite+'/assets/official/taffish-logo.webp',site_name:'TAFFISH Hub'}))
        tags.push('<meta property="og:'+name+'" content="'+esc(value)+'">');
      const data={'@context':'https://schema.org','@type':'CollectionPage',url:loc,name:title,
        inLanguage:label,description:desc,isPartOf:{'@type':'WebSite','@id':publicSite+'/#website',name:'TAFFISH Hub',url:publicSite+'/'}};
      if(page==='index.html'||page==='notices.html')data.citation=citation;
      const match=page.match(/^apps\/([^/]+)\/(?:([^/]+)\/)?index\.html$/);
      if(match){
        const [,app,version]=match,group=apps.get(app);
        assert(group?.length);
        modified=releaseDate(group);
        if(version){
          const row=group.find(r=>r.v.version===version);
          assert(row);
          tags.push('<link rel="alternate" type="text/markdown" href="/ai/'+app+'/'+version+'/index.md">');
          if(row.v.example_reports)data.mentions=mentions([row],lang);
          data['@type']='WebPage';
          data.mainEntity={'@type':'SoftwareApplication',name:app,softwareVersion:version,url:loc,
            description:row.v.summary,sameAs:row.v.repository+'/tree/'+row.v.raw.source.commit};
        }else data.about={'@type':'SoftwareApplication',name:app,url:loc};
        tags.push('<link rel="alternate" type="application/json" href="/ai/'+app+'/index.json">');
      }
      if(page==='flows/index.html'){
        const docs=mentions([...apps.values()].flat(),lang);
        if(docs.length)data.mentions=docs;
        tags.push('<link rel="alternate" type="application/json" href="/data/flow-directory.json">');
        const list=Array.from(body.matchAll(/<article class="fd-row"[^>]* data-app="([^"]+)" data-release="([^"]+)"/g),
          ([,app,version],i)=>{
            assert(apps.get(app)?.some(({v})=>v.version===version&&v.kind==='flow'));
            return {'@type':'ListItem',position:i+1,name:app,url:publicSite+'/'+lang+'/apps/'+app+'/'+version+'/'};
          });
        data.mainEntity={'@type':'ItemList',numberOfItems:list.length,itemListElement:list};
      }
      if(!duplicate)urls.set(loc,validDate(modified)?modified:null);
      tags.push('<script type="application/ld+json">'+safeJSON(data)+'</script>');
    }
    body=body.replace(/<head>[\s\S]*?<\/head>/i,head=>head
      .replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g,'')
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/ig,'')
      .replace('</head>',()=>tags.join('\n')+'\n</head>'));
    // Keep any internal article/diagram footer; replace only the page footer.
    const start=body.lastIndexOf('<footer'),end=body.indexOf('</footer>',start);
    assert(start>=0&&end>start,'Missing page footer: '+path);
    body=body.slice(0,start)+footer(lang)+body.slice(end+9);
    const guide='<a href="/'+lang+'/knowledge/">'+(zh?'复现指南':'Reproduction guide')+'</a>';
    if(page==='index.html')body=body.replace(/(<section class="disc-hero"[\s\S]*?)(<\/nav>\s*<\/section>)/,
      (_,hero,end)=>hero+' '+guide+' <a href="/'+lang+'/ai/">'+(zh?'AI 阅读入口':'AI reference')+'</a>'+end);
    write(path,body);
  }
  function finish(){
    const locations=[...urls.keys()].sort();
    assert(locations.length<=50000);
    const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
      locations.map(u=>'<url><loc>'+esc(u)+'</loc>'+(urls.get(u)?'<lastmod>'+urls.get(u)+'</lastmod>':'')+'</url>').join('\n')+'\n</urlset>\n';
    assert(Buffer.byteLength(xml)<50_000_000);
    write('sitemap.xml',xml);
    write('robots.txt',local?'User-agent: *\nDisallow: /\n':'User-agent: *\nAllow: /\nSitemap: '+publicSite+'/sitemap.xml\n');
    return {urls:locations.length,local};
  }
  return {emit:(path,body,modified)=>path.endsWith('.html')?html(path,body,modified):write(path,body),finish};
}
