import test from 'node:test';
import assert from 'node:assert/strict';
import {reportIndex,aiReports} from '../portal/reports.mjs';
import {reportLinks} from '../runtime/live/report-links.mjs';
import {book} from '../ai/pages.mjs';
import {discovery} from '../portal/geo.mjs';

const commit='a'.repeat(40),app='example-flow',version='1.2-r3';
const target={app,version,commit,role:'workflow'};
const file={kind:'main',path:'rnaseq-flows/examples/case/04_reports/demo.html',zh:'案例 & 报告',en:'Example report',bytes:500};
const data=[{targets:[target],files:[file]}];
const row={app,version,repository:'https://github.com/taffish/'+app,raw:{source:{commit}},kind:'flow',help:false,command:'taf-'+app,summary:'Example'};
const zh=(a,b)=>a,en=(a,b)=>b;
test('No implicit default, nearest release, tool or different source; exact works without an interface',()=>{
  const get=reportIndex(data);
  for(const key of [{version:'1.2-r2',default:true},{app:'other-flow'}])assert.equal(get({...row,...key}),undefined);
  for(const key of [{kind:'tool'},{raw:{source:{commit:'b'.repeat(40)}}},{repository:row.repository+'-fork'}])
    assert.throws(()=>get({...row,...key}),/identity mismatch/);
  const v={...row,example_reports:get(row)};
  assert.match(reportLinks(v,zh,true),/查看示例报告.*1\.2-r3/);
  assert.match(reportLinks(v,en),/View example report/);
  assert.match(reportLinks(v,zh),/案例 &amp; 报告/);
  assert.equal(reportLinks(row,en),'');
  const item={status:"missing",example_reports:aiReports(get(row))};
  let text;
  book({v,key:app+'/'+version,item},(p,s)=>{text=s});
  assert(text.includes(item.example_reports[0].url));
  assert.match(text,/No interface/);
});
test('Reviewed HTML only, no duplicates or bad translations',()=>{
  const bad=f=>reportIndex([{targets:[target],files:[{...file,...f}]}]);
  for(const path of ['flows/example/unknown.html','rnaseq-flows/examples/../file.html','//elsewhere.test/x.html',
    'https://elsewhere.test/case.html','rnaseq-flows/examples/a.html?x','rnaseq-flows/examples/x/run.manifest.json'])
    assert.throws(()=>bad({path}),/Unreviewed/);
  for(const f of [{bytes:0},{zh:''},{en:' '},{kind:'supplement'}])assert.throws(()=>bad(f));
  assert.throws(()=>reportIndex(data.concat(data)),/Duplicate/);
  assert.throws(()=>reportIndex([{targets:[target,target],files:[file]}]),/Ambiguous/);
  assert.throws(()=>reportLinks({...row,example_reports:[{url:'javascript:void(0)'}]},en),/Invalid/);
});
test('One shared report is mentioned once on the directory and only on its exact canonical releases',()=>{
  const reports=reportIndex(data)(row),v={...row,example_reports:reports};
  const apps=new Map([[app,[{v},{v:{...row,version:'1.2-r1'}}]],['other',[{v:{...v,app:'other'}}]]]);
  for(const mode of ['github','preview']){
    let body;
    const geo=discovery({apps,write:(_,s)=>{body=s},mode});
    function check(path,n){
      geo.emit(path,'<html><head><title>Test</title></head><body><footer></footer></body></html>');
      assert.equal(body.includes('noindex,follow'),mode==='preview');
      const data=JSON.parse(body.match(/application\/ld\+json">([^<]+)/)[1]);
      if(!n)return assert(!data.mentions);
      assert.equal(data.mentions.length,1);
      assert.equal(data.mentions[0].name,path.startsWith('en')?file.en:file.zh);
      assert.equal(data.mentions[0].mentions.length,n);
      assert(data.mentions[0].mentions.every(x=>x.softwareVersion===version));
    }
    check('zh/flows/index.html',2);
    check('en/apps/'+app+'/'+version+'/index.html',1);
    check('en/apps/'+app+'/1.2-r1/index.html',0);
  }
});
