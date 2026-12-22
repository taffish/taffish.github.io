import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {start,origin,receipt,served,prepare} from './browser-kit.mjs';
import {disable} from './no-script.mjs';
prepare();
const stamp='reports-'+Date.now();
const result={receipt:receipt(),origin,passed:false,pages:[],checks:[]};
const row='.fd-row[data-app="bam-qc-flow"]';
const selector='a[data-example-report]';
const expected='https://taffish.github.io/flows/bam-qc-flow/example-out/04_reports/';
const links=[expected+'bam_qc_report.html',expected+'multiqc_report.html'];
try{
  assert.equal(await served(),result.receipt);
  const browser=await start(result);
  try{
    for(const [lang,width] of [['zh',1280],['en',375]]){
      const {go,size,call,js,wait,cap}=await browser.tab();
      await size(width,850);
      if(lang==='en')await call('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("taffish-site-appearance","dark")'});
      const home='/'+lang+'/';
      async function check(parent,n){
        const q=JSON.stringify(parent+' '+selector);
        await wait('document.readyState==="complete" && document.querySelectorAll('+q+').length==='+n);
        assert(await js('document.documentElement.scrollWidth<=innerWidth+1'));
        const rows=await js('Array.from(document.querySelectorAll('+q+'),a=>({url:a.href,valid:a.target==="_blank"&&a.relList.contains("noopener")&&a.relList.contains("noreferrer"),name:a.innerText,h:a.getBoundingClientRect().height}))');
        assert(rows.every(r=>r.valid&&r.h>=36));
        result.checks.push({lang,width,parent,n});
        return rows;
      }
      await go(home+'flows/');
      await wait('!!document.querySelector("[data-flow-filters]:not([hidden])")');
      await js("document.querySelector('[data-view=all]').click()");
      await wait('document.querySelector("[data-view=all]").getAttribute("aria-pressed")==="true"');
      const samples=await js(`[...document.querySelectorAll("#flow-guides .fd-row[data-reports='1']")].map(row=>{
        const group=row.querySelector('details.fd-samples');
        const reports=[...row.querySelectorAll('a[data-example-report]')];
        const count=reports.length;
        const summary=group?.querySelector(':scope > summary');
        const folded=!!group&&!group.open&&!!summary?.getClientRects().length;
        const visible=reports.filter(r=>r.checkVisibility({visibilityProperty:true})).length;
        if(folded)summary.click();
        return {app:row.dataset.app,count,group:!!group,folded,visible,open:!!group?.open,label:summary?.innerText};
      })`);
      assert.equal(samples.length,5);
      assert(samples.some(s=>!s.group),'At least one same-release, single report is linked directly');
      for(const s of samples){
        if(s.group){
          assert(s.folded && s.visible===0 && s.open,JSON.stringify(s));
          assert.equal(s.label.trim(),lang==='zh'?'示例报告（'+s.count+'）':'Example reports ('+s.count+')');
        }
        else assert(s.count===1 && s.visible===1,s.app);
      }
      result.checks.push({lang,width,samples});
      assert.equal(new Set((await check('#flow-guides',9)).map(r=>r.url)).size,7);
      assert.deepEqual((await check(row,2)).map(r=>r.url),links);
      if(lang==='en')assert(await js('document.documentElement.dataset.palette==="dark"'));
      await js('document.querySelector('+JSON.stringify(row)+').scrollIntoView({block:"center",behavior:"instant"})');
      await cap(stamp+'-'+lang+'-flows');
      await js('document.querySelector(\''+row+' h3 a\').click()');
      await wait('location.pathname.endsWith("/app.html") && !!document.querySelector("#install-command")');
      const items=await check('.ref-overview',2);
      assert.deepEqual(items.map(r=>r.url),links);
      assert(items[0].name.includes(lang==='zh'?'查看示例报告':'View example report'));
      await cap(stamp+'-'+lang+'-version');
      for(const v of ['0.1.0-r1','0.2.0-r1']){
        await js('document.querySelector(\'#versions a[href*="'+v+'"]\').click()');
        await wait('document.querySelector("#install-command")?.innerText.includes("'+v+'")');
        await check('.ref-overview',v==='0.1.0-r1'?0:2);
      }
      const other=lang==='en'?'zh':'en';
      await js('document.querySelector(\'[data-locale="'+other+'"]\').click()');
      await wait('location.pathname.startsWith("/'+other+'/")&&document.querySelector("[data-example-report]")?.innerText.includes("'+(other==='en'?'View example report':'查看示例报告')+'")');
      assert.deepEqual((await check('.ref-overview',2)).map(r=>r.url),links);
      await go(home+'app.html?app=rnaseq-report-flow&version=0.3.0-r2');
      await wait('document.querySelector("#install-command")?.innerText.includes("rnaseq-report-flow")');
      const yeast=await check('.ref-overview',2);
      assert(yeast.every(r=>r.name.includes('MiB')&&r.url.includes('/rnaseq-flows/')));
      assert(await js('document.querySelector(".flow-example-info")?.innerText.includes("'+(lang==='zh'?'本版汇编':'Compiled by this release')+'")'));
      await cap(stamp+'-'+lang+'-rna');
    }
    const {reader,find,size}=await disable(browser);
    await size(360,800);
    const nojs=reader(result.pages);
    const root=await nojs.read('/llms.txt');
    assert(root.includes('versions[].example_reports'));
    const index=JSON.parse(await nojs.read('/ai/bam-qc-flow/index.json'));
    const item=index.versions.find(x=>x.version==='0.2.0-r1');
    assert.deepEqual(item.example_reports.map(r=>r.url),links);
    assert(!index.versions.find(x=>x.version==='0.1.0-r1').example_reports);
    const text=await nojs.read(item.guide);
    for(const url of links){
      assert(text.includes(']('+url+')'));
      for(const lang of ['en','zh'])for(const path of [item.landing[lang],'/'+lang+'/flows/'])
        await find(new URL(path,origin),'main '+selector+'[href="'+url+'"]');
    }
    assert.deepEqual(result.errors,[]);
    assert.equal(result.receipt,await served());
    assert.equal(result.receipt,receipt());
    result.passed=true;
  }finally{await browser.stop()}
}catch(e){result.failure=e.stack;throw e}
finally{
  writeFileSync('evidence/'+stamp+'.json',JSON.stringify(result,null,2),{flag:'wx'});
  console.log(stamp,result.passed);
}
