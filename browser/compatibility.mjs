import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {start,prepare,receipt,served,origin} from './browser-kit.mjs';
import {disable} from './no-script.mjs';

prepare();
const id='compatibility-'+Date.now();
const report={receipt:receipt(),passed:false,checks:[],screens:[]};
let browser;
try{
  assert.equal(await served(),report.receipt);
  browser=await start(report);
  const {js,wait,size,go,cap}=await browser.tab();
  const check=async (path,where,expr)=>{
    report.at=path;
    await go(path);
    await wait('location.pathname==='+JSON.stringify(where)+' && document.readyState==="complete" && ('+expr+')');
    report.checks.push([path,where]);
  };
  await check('/','/en/index.html','document.documentElement.lang==="en"');
  await js('localStorage.setItem("taffish_hub_locale","zh");localStorage.setItem("taffish_hub_page_size","50");true');
  await check('/?kind=tool&sort=recent&page=2#content','/zh/browse/index.html',
    'location.hash==="#content" && document.querySelector("[data-page]").textContent.startsWith("2 /") && document.querySelector("[data-size]").value==="50" && document.querySelector("[name=sort]").value==="recent"');
  await check('/?q=search&kind=flow&container=1&deps=1&lang=en&per_page=100','/en/browse/index.html',
    'document.querySelector("[name=q]").value==="search" && document.querySelector("[name=kind]").value==="flow" && document.querySelector("[name=deps]").checked && document.querySelector("[name=container]").checked && document.querySelector("[data-size]").value==="100"');
  assert.equal(await js('localStorage.getItem("taffish_hub_page_size")'),'50');
  await js('const n=document.querySelector("[data-size]");n.value="25";n.dispatchEvent(new Event("change",{bubbles:true}))');
  assert.equal(await js('localStorage.getItem("taffish_hub_page_size")'),'25');
  await check('/flows/','/zh/flows/index.html','document.querySelector("footer.hub-foot")');
  await js('document.querySelector("a[data-locale=en]").click()');
  await wait('document.documentElement.lang==="en" && document.querySelector(".hub-foot").innerText.includes("Paper")');
  await check('/browse/','/en/browse/index.html','document.querySelector("[data-size]").value==="25"');
  for(const [lang,width,theme] of [['en',1360,'light'],['zh',375,'dark'],['en',320,'dark'],['zh',768,'light']]){
    await size(width,920);
    await js('localStorage.setItem("taffish-site-appearance",'+JSON.stringify(theme)+')');
    await check('/'+lang+'/notices.html','/'+lang+'/notices.html','document.querySelector(".hub-notices")');
    await js('window.scrollTo(0,document.body.scrollHeight)');
    const info=await js(`({
      lang:document.documentElement.lang,dark:document.documentElement.dataset.palette==='dark',
      overflow:document.documentElement.scrollWidth>innerWidth,
      licenses:document.querySelectorAll('main a[href$="-license.txt"]').length,
      brand:document.querySelector('footer.hub-foot')?.firstElementChild.textContent.trim(),
      doi:document.querySelector('footer a[href^="https://doi.org/"]')?.href,
      contact:document.querySelector('footer a[href^="mailto:"]')?.href,
      tabs:[...document.querySelectorAll('.hub-notices a[href^=http],footer a[href^=http]')].every(a=>a.target==='_blank'&&a.rel.includes('noopener')),
      overlap:[...document.querySelectorAll('footer a')].some(a=>a.getBoundingClientRect().right>innerWidth)
    })`);
    assert.deepEqual(info,{lang:lang==='en'?'en':'zh-CN',dark:theme==='dark',overflow:false,licenses:4,
      brand:'TAFFISH Hub',
      doi:'https://doi.org/10.1093/bioinformatics/btag825',contact:'mailto:support@taffish.com',tabs:true,overlap:false});
    const key=id+'-'+lang+'-'+width;await cap(key);report.screens.push(key+'.png');
  }
  const plain=await disable(browser);
  for(const path of ['/','/browse/','/flows/','/zh/notices.html','/en/notices.html']){
    const url=new URL(path,origin);
    const nodeId=await plain.find(url,'html[lang="'+(path.startsWith('/zh/')?'zh-CN':'en')+'"] body:has(footer a[href^="mailto:"])');
    const {outerHTML}=await plain.call('DOM.getOuterHTML',{nodeId});
    assert(outerHTML.includes('mailto:support@taffish.com')&&outerHTML.includes('10.1093/bioinformatics/btag825'));
    if(path.includes('notices'))assert(outerHTML.includes('content-license.txt'));
    report.checks.push(['no-js',path]);
  }
  assert.equal(await served(),report.receipt);assert.deepEqual(report.errors,[]);
  report.passed=true;delete report.at;
}catch(e){report.failure=e.stack;throw e}
finally{
  await browser?.stop();
  writeFileSync('evidence/'+id+'.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(id,report.passed);
}
