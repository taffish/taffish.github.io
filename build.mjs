import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {collect,head} from './ingest/index.mjs';
import {root} from './common.mjs';
import {publishLocal} from './pipeline.mjs';
import {retained} from './portal/retained.mjs';

const {values:v}=parseArgs({options:{live:{type:'boolean'},cold:{type:'boolean'},github:{type:'boolean'}}});
assert([v.live,v.github].filter(Boolean).length===1,'Choose --live (local preview), or --github (CI)');
if(v.github)assert(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_OUTPUT&&!v.cold);
const mode=v.github?'github':'approved';
const source={cold:!!v.cold,cacheDir:join(root,'.work','inputs')};
const data=await collect(source);
assert(data.catalog&&[...data.packageStates.values()].every(s=>!['unknown','conflict'].includes(s.state)),
  'Unresolved Index bindings: keep the prior build');
data.retained=retained(join(root,'public'));
const result=await publishLocal(data,{mode,confirm:()=>head(source)});
const {site,unchanged,receipt,check,reused,rebuilt}=result;
console.log(JSON.stringify({mode,site,unchanged,seen:data.indexCommit,stats:data.stats,
  rebuilt:rebuilt.length,reused:reused.length,receipt,check},null,2));
if(v.github){
  assert(!receipt.localOnly&&!receipt.preview);
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'site='+site+'\ncommit='+data.indexCommit+'\nchanged='+(!unchanged)+'\n');
}
