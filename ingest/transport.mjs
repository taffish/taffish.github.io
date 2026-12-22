// Transport has no version-selection policy. The Index pins all resources.
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {sha,relPath} from '../common.mjs';

const M=1024**2;
export const oid=s=>{assert.match(s,/^[a-f0-9]{40}$/);return s};
export function urlFor(repo,commit,path){
  assert.match(repo,/^https:\/\/github\.com\/taffish\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/);
  return repo.replace('github.com','raw.githubusercontent.com')+'/'+oid(commit)+'/'+relPath(path).split('/').map(encodeURIComponent).join('/');
}
export function descriptor(d,limit){
  assert(Number.isSafeInteger(d?.bytes)&&d.bytes>0&&d.bytes<=limit,'Invalid asset length');
  assert.match(d.sha256,/^[a-f0-9]{64}$/);
}
export function checked(b,d){
  assert(Buffer.isBuffer(b)&&b.length===d.bytes,'Unexpected byte count');
  assert.equal(sha(b),d.sha256,'Digest mismatch');
  return b;
}
export function open({cacheDir,fetcher,cold=false}={}){
  const stats={requests:0,hits:0,misses:0,cacheRepairs:0,downloaded:0};
  const api='https://api.github.com/repos/taffish/taffish-index/git/ref/heads/main';
  const indexRepo='https://github.com/taffish/taffish-index';
  async function get(url,limit){
    const headers={'User-Agent':'TAFFISH-Hub/2','Accept-Encoding':'identity'};
    if(!fetcher&&url===api&&process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
    for(let attempt=0;;attempt++){
      stats.requests++;
      let res;
      try{res=await (fetcher??fetch)(url,{headers,redirect:'error',signal:AbortSignal.timeout(60000)})}
      catch(e){if(attempt>=2)throw e;await pause(500*2**attempt);continue}
      if(attempt<2&&[429,500,502,503,504].includes(res.status)){
        await res.body?.cancel();
        const seconds=Number(res.headers.get('retry-after')??(2**attempt));
        if(!(seconds>=0&&seconds<=60))throw new Error('Deferred by source: HTTP '+res.status);
        await pause(1000*seconds);
        continue;
      }
      assert(res.status===200&&res.body,'HTTP '+res.status+' at '+new URL(url).pathname);
      const size=res.headers.get('content-length');
      if(size!==null)assert(/^\d+$/.test(size)&&Number(size)<=limit,'Oversized HTTP body');
      const chunks=[];let bytes=0;
      for await(const chunk of res.body){
        bytes+=chunk.length;
        assert(bytes<=limit,'Source size limit exceeded');
        chunks.push(chunk);
      }
      assert(bytes>0&&(size===null||res.headers.has('content-encoding')||bytes===Number(size)),'Empty or truncated transport');
      return Buffer.concat(chunks);
    }
  }

  const dir=cacheDir&&join(resolve(cacheDir),'sources-v2',fetcher?'test':'github');
  function save(file,bytes){
    fs.mkdirSync(dir,{recursive:true});
    const tmp=file+'.'+randomUUID();
    fs.writeFileSync(tmp,bytes,{flag:'wx'});fs.renameSync(tmp,file);
  }
  return {
    stats,
    async head(){
      const ref=JSON.parse(await get(api,65536));
      assert(ref.ref==='refs/heads/main'&&ref.object?.type==='commit','Invalid Index ref');
      return oid(ref.object.sha);
    },
    async index(commit){
      const bytes=await get(urlFor(indexRepo,commit,'index/index.json'),64*M);
      if(dir)save(join(dir,sha(bytes)),bytes);
      return bytes;
    },
    async asset(repo,commit,d,limit){
      descriptor(d,limit);
      const url=urlFor(repo,commit,d.path), file=dir&&join(dir,d.sha256);
      // Bytes are immutable across catalog commits. Recheck even a warm cache.
      if(file&&!cold)try{
        const st=fs.lstatSync(file);
        assert(st.isFile()&&st.size===d.bytes);
        const b=checked(fs.readFileSync(file),d);
        stats.hits++;return b;
      }catch(e){if(e.code!=='ENOENT')stats.cacheRepairs++}
      stats.misses++;
      const bytes=await get(url,d.bytes);stats.downloaded+=bytes.length;
      checked(bytes,d);
      if(file)save(file,bytes);
      return bytes;
    }
  };
}
