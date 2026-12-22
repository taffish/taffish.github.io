// A one-command local audit of the selected public inputs and rendered release.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {root,sha} from '../common.mjs';
process.chdir(root);
const read=()=>sha(readFileSync('dist-approved/build-receipt.json'));
const report={receipt:read(),checks:{},passed:false};
const file=join('evidence','validation-'+Date.now()+'.json');
mkdirSync('evidence',{recursive:true});
const check=(id,args)=>{
  let message;
  try{message=execFileSync(process.execPath,args,{encoding:'utf8',maxBuffer:16*1024**2});}
  catch(err){console.error(err.stdout?.slice(-1200));throw err}
  report.checks[id]=message.trim();
  console.log(id,message.trim().slice(-325));
  assert.equal(read(),report.receipt);
};
try{
  const tests=['tests','portal/tests'].flatMap(d=>readdirSync(d).filter(f=>f.endsWith('.test.mjs')).map(f=>join(d,f)));
  check('regression',['--test','--test-reporter=spec','ingest/test.mjs',...tests]);
  for(const id of ['audit','examples','lookup-audit','readiness','navigation-audit','lexicon-audit','flow-audit','report-audit'])
    check(id,['tests/'+id+'.mjs','dist-approved',...id==='readiness'?['--require-bound']:[]]);
  check('search-audit',['tests/search-audit.mjs']);
  check('simulate',['tests/rehearse.mjs']);
  report.passed=true;
}finally{
  writeFileSync(file,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(file,report.passed);
}
