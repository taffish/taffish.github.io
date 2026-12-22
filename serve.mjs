import {createServer} from 'node:http';
import {join,extname} from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {root,relPath} from './common.mjs';
const port=Number(process.argv[2]??process.env.FORGE_PORT??49864);
assert(Number.isInteger(port)&&port>=1024&&port<65536);
const dir=join(root,'dist-approved');
const types={html:'text/html',md:'text/plain',txt:'text/plain',css:'text/css',json:'application/json',
  js:'text/javascript',mjs:'text/javascript',ico:'image/x-icon',svg:'image/svg+xml',woff2:'font/woff2',png:'image/png',gz:'application/gzip',xml:'application/xml',webp:'image/webp'};
assert(fs.existsSync(join(dir,'build-receipt.json')));
createServer((req,res)=>{
  try{
    assert(['HEAD','GET'].includes(req.method)&&['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host));
    const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1));
    const name=join(dir,relPath(p+(p.endsWith('/')||!p?'index.html':'')));
    const data=fs.readFileSync(name);
    const type=types[extname(name).slice(1)]||'application/octet-stream';
    res.writeHead(200,{'Content-Length':data.length,'Content-Type':type+(type.startsWith('text/')?'; charset=utf-8':''),
      'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','X-Robots-Tag':'noindex'});
    res.end(req.method==='HEAD'?null:data);
  }catch{res.writeHead(404).end()}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/zh/'));
