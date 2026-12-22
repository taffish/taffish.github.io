// Optional local comparison. Run from the new preview with the target site
// and loopback port supplied by FORGE_SITE and FORGE_PORT respectively.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {start,origin,receipt,served,prepare,read} from './browser-kit.mjs';
prepare();
const rows=JSON.parse(read('versions.json')).versions;
const cases=[['agat',['转换']],['bcftools',['VCF 排序']],['openms',['mzML']],
  ['bamtools',['BAM 排序','按坐标排序','按名称排序']],['bam-qc-flow',['质控']]];
const report={origin,receipt:receipt(),checks:[],passed:false};
assert.equal(report.receipt,await served());
const b=await start(report);
try{
  const {size,go,js,wait}=await b.tab({clipboard:false});
  for(const [name,queries] of cases){
    const r=rows.find(x=>x.app===name&&x.default);
    for(const [width,height] of [[1360,920],[375,855]]){
      await size(width,height);
      const path='/zh/'+r.url+'&view=help';
      await go(path);
      await wait('location.pathname+location.search==='+JSON.stringify(path)+'&&document.documentElement?.dataset.liveReady==="1"&&document.querySelector(".app-shell[data-ref-ready]")!==null');
      await js('document.fonts.ready.then(()=>true)');
      const view=await js('('+function(){
        const rows=document.querySelectorAll('[data-ref-row]');
        return {px:document.documentElement.scrollHeight,width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,
          rows:rows.length,initial:Array.from(rows).filter(r=>r.getClientRects().length).length};
      }.toString()+')()');
      assert.equal(view.rows,r.usages);
      assert.equal(view.width,width);
      assert(view.overflow<=1);
      const result={};
      for(const query of queries)result[query]=await js('('+function(q){
        const box=document.getElementById('ref-query');
        box.value=q;box.dispatchEvent(new Event('input',{bubbles:true}));
        const rows=Array.from(document.querySelectorAll('[data-ref-row]')).filter(r=>r.getClientRects().length);
        const total=document.querySelector('[data-group=all] small');
        return {hits:total?Number(total.textContent):rows.length,first:rows[0]?.querySelector('a')?.getAttribute('href')};
      }.toString()+')('+JSON.stringify(query)+')');
      report.checks.push({app:name,version:r.version,...view,result});
      console.log(name,width,view.px,view.initial);
    }
  }
  assert.deepEqual(report.errors,[]);
  assert.equal(report.receipt,await served());
  report.passed=true;
}finally{
  await b.stop();
  const path='evidence/measure-'+Date.now()+'-'+process.pid+'.json';
  writeFileSync(path,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(path,report.passed);
}
