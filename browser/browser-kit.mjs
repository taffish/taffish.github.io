// A temporary headless profile and isolated tabs for the read-only Hub tests.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readFileSync, realpathSync, mkdirSync} from 'node:fs';

// Keep reports under this directory even when invoked at the project root.
export const folder=fileURLToPath(new URL('.',import.meta.url));
export const site=process.env.FORGE_SITE||join(folder,'../dist-approved/');
assert.ok(isAbsolute(site),'FORGE_SITE must be the absolute directory of the site');
export const sha=data=>createHash('sha256').update(data).digest('hex');
export const read=file=>readFileSync(join(site,file));
export const receipt=()=>sha(read('build-receipt.json'));
export async function served() {
  // Audits are separated by long Chrome runs; never reuse an idle probe socket.
  const r=await fetch(origin+'/build-receipt.json',{redirect:'error',headers:{connection:'close'}});
  assert.equal(r.status,200);
  return sha(Buffer.from(await r.arrayBuffer()));
}
export function prepare(){
  process.chdir(folder);
  mkdirSync('evidence',{recursive:true});
  assert.equal(realpathSync('evidence'),realpathSync('.')+'/evidence');
}

import {setTimeout as delay} from 'node:timers/promises';

const port=process.env.FORGE_PORT||'49864';
assert.match(port,/^[1-9]\d{3,4}$/);
assert.ok(Number(port)>=1024&&Number(port)<=65535);
export const origin='http://127.0.0.1:'+port;
export async function start(report) {
  const dir=await mkdtemp(join(tmpdir(),'hub-forge-ui-'));
  const chrome=spawn(process.env.CHROME_PATH||(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
    ['--headless','--disable-gpu','--disable-component-update','--disable-background-networking','--disable-sync','--no-first-run',
      '--disable-renderer-backgrounding','--disable-background-timer-throttling','--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--user-data-dir='+dir,'--remote-debugging-pipe','about:blank'],
    {stdio:['ignore','ignore','pipe','pipe','pipe']});
  const pending=new Map(), errors=report.errors=[];
  let serial=0,buf='',log='',exit='';
  chrome.stderr.on('data',d=>{log=(log+d.toString()).slice(-1200)});
  const closed=new Promise(resolve=>{
    function done(reason) {
      exit=reason+' '+log;
      for(const cb of pending.values())cb({error:{message:exit}});
      pending.clear();resolve();
    }
    chrome.once('error',e=>done(String(e)));chrome.once('exit',(code,signal)=>done('Chrome exited '+(code??signal)));
  });
  function rpc(method,params={},sessionId){
    if(exit)return Promise.reject(Error(exit));
    return new Promise((ok,no)=>{
      const id=++serial;
      const timeout=setTimeout(()=>{pending.delete(id);no(Error('Timed out: '+method));},20000);
      pending.set(id,r=>{clearTimeout(timeout);if(r.error)no(Error(r.error.message));else ok(r.result);});
      chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data',d=>{
    buf+=d;let idx;
    while((idx=buf.indexOf('\0'))!==-1){
      const m=JSON.parse(buf.slice(0,idx));buf=buf.slice(idx+1);
      if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);continue;}
      const p=m.params;
      switch(m.method){
        case 'Runtime.exceptionThrown':errors.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text);break;
        case 'Network.responseReceived':if(p.response.status>=400)errors.push([p.response.url,p.response.status]);break;
        case 'Network.requestWillBeSent':if(/^https?:/.test(p.request.url)&&!p.request.url.startsWith(origin+'/'))errors.push('Outside preview: '+p.request.url);break;
        case 'Network.loadingFailed':if(!p.canceled)errors.push([p.errorText,p.blockedReason,p.type]);break;
      }
    }
  });
  async function stop(){
    if(!exit)try{await rpc('Browser.close')}catch{}
    if(!exit)await Promise.race([closed,delay(1800,undefined,{ref:false})]);
    if(!exit){chrome.kill();await closed}
    for(const pipe of chrome.stdio)pipe?.destroy();
    await rm(dir,{force:true,recursive:true,maxRetries:4,retryDelay:100});
  }
  async function tab({clipboard=true}={}){
    const {targetId}=await rpc('Target.createTarget',{url:'about:blank',background:true});
    const {sessionId}=await rpc('Target.attachToTarget',{targetId,flatten:true});
    const call=(method,params)=>rpc(method,params,sessionId);
    await Promise.all(['Runtime','Page','Network','DOM'].map(x=>call(x+'.enable')));
    if(clipboard)await call('Page.addScriptToEvaluateOnNewDocument',{source:'Object.defineProperty(navigator,"clipboard",{configurable:true,value:{async writeText(text){window.__copy=text;}}});'});
    async function js(expression){
      const x=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description||x.exceptionDetails.text);
      return x.result.value;
    }
    async function go(path){
      assert.ok(path.startsWith('/')&&!path.startsWith('//'));
      assert.equal(new URL(path,origin).origin,origin);
      const result=await call('Page.navigate',{url:origin+path});
      if(result.errorText)throw Error(result.errorText+' '+path);
    }
    async function wait(expr){
      let why='';
      for(let i=0;i<220;i++){
        try{if(await js(expr))return;}catch(e){
          why=e.message;if(!/context.*destroyed|context with specified id|context.*available|navigated/i.test(why))throw e;
        }
        await delay(i<8?10:32);
      }
      throw Error('Unmet: '+expr+' '+why+' '+await js('document.querySelector("#hub-form")?.innerText?.slice(0,160)'));
    }
    const size=(width=1360,height=920)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
    async function cap(name){
      await call('Page.bringToFront');
      await delay(350);
      const {data}=await call('Page.captureScreenshot',{format:'png'});
      await writeFile('evidence/'+name+'.png',Buffer.from(data,'base64'),{flag:'wx'});
    }
    await size();
    return {call,js,go,wait,size,cap,focus:()=>call('Page.bringToFront')};
  }
  try{
    report.chrome=(await rpc('Browser.getVersion')).product;
    return {tab,stop};
  }catch(e){await stop();throw e}
}
