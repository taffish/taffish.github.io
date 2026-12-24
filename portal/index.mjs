// Public routes share the version inventory with the dynamic reader and AI layer.
// This module owns no cache, production paths, network access or App-specific logic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {files} from '../common.mjs';
import {livePath} from '../runtime/live/routes.mjs';
import {buildBrowse} from './browse.mjs';
import {buildSearch} from './search.mjs';

const root=fileURLToPath(new URL('.',import.meta.url));
const seed=p=>readFileSync(join(root,'templates',p),'utf8');
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9][\w.+-]*$/.test(x);
const id=v=>v.app+'/'+v.version;
const recent=(a,b)=>(b.updated||'').localeCompare(a.updated||'')||id(a).localeCompare(id(b),'en');
const order=(a,b)=>Number(b.default)-Number(a.default)||recent(a,b);
const tFor=lang=>(zh,en)=>lang==='zh'?zh:en;

function staticLinks(html,file){
  return html.replace(/href="([^"]*?apps\/[^"]*)"/g,(all,s)=>{
    const u=new URL(s.replaceAll('&amp;','&'),'https://preview.invalid/'+file);
    if(/^\/(en|zh)\/apps\/[\w.+-]+\/(?:[\w.+-]+\/)?$/.test(u.pathname))return all;
    if(u.origin!=='https://preview.invalid'||!/^\/(en|zh)\/apps\//.test(u.pathname))return all;
    const overview=u.pathname.match(/^(\/(?:en|zh)\/apps\/([^/]+)\/([^/]+)\/)index\.html$/);
    if(overview&&valid(overview[2])&&valid(overview[3])&&!u.search&&!u.hash)return 'href="'+overview[1]+'"';
    return 'href="'+livePath(u).replaceAll('&','&amp;')+'"';
  });
}

// Old bookmarks are real, readable English pages when scripts are off. Resolve
// relative links at their original location before removing the locale prefix.
const aliases=new Set(['en/index.html','en/browse/index.html','en/flows/index.html']);
function legacyEntry(page,html){
  const base='https://preview.invalid/'+page;
  return html.replace(/\b(href|src|data-root)="([^"]+)"/g,(all,attr,value)=>{
    if(/^(?:[a-z]+:|#|\/)/i.test(value))return all;
    const u=new URL(value,base);
    return attr+'="'+u.pathname+u.search+u.hash+'"';
  }).replace('<meta charset="utf-8">',m=>m+'<script data-entry="'+page.slice(3)+'" src="/assets/entry.js"></script>');
}

function context(opts){
  const {index,versions,write}=opts;
  const apps=new Map(),byKey=new Map(),commands=new Map(),tags=new Map();
  const insert=(map,key,value)=>{
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(value);
  };
  for(const row of versions){
    assert.ok(valid(row.app)&&valid(row.version)&&row.url==='apps/'+id(row)+'/index.html','Invalid version identity');
    const pkg=index.packages?.[row.app], value=pkg?.versions?.[row.version];
    assert.ok((!value?.version_id||value.version_id===row.version)&&!byKey.has(id(row)),id(row));
    const v={...row,default:pkg?pkg.latest===row.version:!!row.default,raw:value??{}};
    byKey.set(id(v),v);
    insert(apps,v.app,v);
    insert(commands,v.command+'/'+v.version,v);
    for(const tag of new Set(v.categories??[]))if(tag)insert(tags,tag,v);
  }
  for(const group of apps.values())group.sort(order);
  const save=(name,body)=>{
    const payload=name.endsWith('.html')?staticLinks(body,name):body;
    write(name,payload);
    if(aliases.has(name))write(name.slice(3),legacyEntry(name,payload));
  };
  const dep=(cmd,ver)=>{
    const matches=commands.get(cmd+'/'+ver);
    return matches?.length===1?matches[0]:undefined;
  };
  return {...opts,save,seed,apps,byKey,tags,dep,versions:[...byKey.values()].sort(recent),tFor};
}


export function buildPortal({versions,rows,index={},write,indexCommit,generation,compare=false}){
  const assets=join(root,'static');
  write('assets/intent.js',readFileSync(join(root,'../runtime/intent.js')));
  for(const name of files(assets))write(name,readFileSync(join(assets,name)));
  const ctx=context({rows,index,indexCommit,generation,write,compare,versions:versions.map(v=>({
    categories:[],keywords:[],dependencies:[],...v,
    url:'apps/'+id(v)+'/index.html',help_url:v.help?'apps/'+id(v)+'/help/index.html':null,
  }))});
  const {usageCounts,leads,...search}=buildSearch(ctx);
  const browse=buildBrowse({...ctx,usageCounts});
  return {browse,search,leads};
}
