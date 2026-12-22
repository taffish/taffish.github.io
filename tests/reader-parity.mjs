// Optional side-by-side check, never an input to generation. The two builds
// must represent exactly the same published contents.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,statSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {sha} from '../common.mjs';
const roots=process.argv.slice(2);
assert.equal(roots.length,2,'Supply two local sites');
const files=roots.map(dir=>p=>readFileSync(join(dir,p)));
const [a,b]=files,receipts=files.map(read=>JSON.parse(read('build-receipt.json')));
const report={sites:files.map(read=>sha(read('build-receipt.json'))),markdown:0,json:0,rebuiltDirectories:0,originals:0};
const hashes=['index_commit','index_sha256','manifest_sha256','ai'];
for(const k of hashes)assert.deepEqual(receipts[0][k],receipts[1][k],k);
const sets=roots.map(dir=>['llms.txt',...readdirSync(join(dir,'ai'),{recursive:true}).map(f=>'ai/'+f)
  .filter(f=>statSync(join(dir,f)).isFile())].sort());
assert.deepEqual(sets[0],sets[1]);
for(const f of sets[0]){
  const before=a(f),after=b(f);
  if(!f.endsWith('.json')){assert(before.equals(after),f);report.markdown++;continue;}
  report.json++;
  if(before.equals(after))continue;
  assert.match(f,/\/index\.json$/);
  const rows=[before,after].map((data,i)=>{
    const {generator,input_sha256,...rest}=JSON.parse(data);
    assert.equal(generator,receipts[i].generator,f);
    assert.equal(input_sha256,receipts[i].input_sha256,f);
    return rest;
  });
  assert.deepEqual(rows[0],rows[1],f);
  report.rebuiltDirectories++;
}
for(const v of JSON.parse(b('versions.json')).versions)if(v.help){
  const path='data/'+v.app+'/'+v.version+'/interface.cwl.gz';
  assert(a(path).equals(b(path)),path);
  report.originals++;
}
assert.equal(report.originals,receipts[1].help);
assert.equal(report.markdown+report.json,receipts[1].ai.files);
report.passed=true;
const output='evidence/reader-parity-'+Date.now()+'.json';
mkdirSync('evidence',{recursive:true});
writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(output,report);
