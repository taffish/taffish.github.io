import {createSource} from './source.mjs';
import {route} from './routes.mjs';
import {render} from './render.mjs';
import {mountGuide} from './guide.mjs';
window.addEventListener('atlas-content-mounted',mountGuide);
const source=createSource(globalThis.taffishRead);
const layouts=new Map();
const content=document.getElementById('content');
const template=document.documentElement.cloneNode(true);
template.querySelector('#content').replaceChildren();
layouts.set(location.pathname,Promise.resolve(template.outerHTML));
function layout(u){
  if(!layouts.has(u.pathname))layouts.set(u.pathname,fetch(u.pathname,{mode:'same-origin',redirect:'error'}).then(res=>{
    if(!res.ok)throw Error('No layout');return res.text();
  }).catch(e=>{layouts.delete(u.pathname);throw e}));
  return layouts.get(u.pathname);
}
const page=async u=>render(source,route(u));
globalThis.liveDoc=async u=>{
  const [html,r]=await Promise.all([layout(u),page(u)]);
  const doc=new DOMParser().parseFromString(html,'text/html');
  doc.title=r.title;
  doc.querySelector('main').innerHTML=r.body;
  return doc;
};
async function start(){
  const u=new URL(location.href),r=await page(u);
  if(r.entry)globalThis.liveBytes=(sha,id)=>{
    if(sha===r.sha256&&id===r.entry.id)return r.bytes;
    throw Error('Different interface');
  };
  if(location.href!==u.href&&location.pathname!==u.pathname)return;
  document.title=r.title;content.innerHTML=r.body;
  content.removeAttribute('aria-busy');
  window.dispatchEvent(new CustomEvent('atlas-content-mounted',{detail:{language:route(u).lang,route:true}}));
  document.documentElement.dataset.liveReady='1';
  if(u.hash&&!u.searchParams.has('build'))requestAnimationFrame(()=>document.getElementById(u.hash.slice(1))?.scrollIntoView());
}
start().catch(err=>{
  console.error(err);document.documentElement.dataset.liveReady='error';
  content.removeAttribute('aria-busy');
  content.querySelector('[role=status]').textContent=document.documentElement.lang.startsWith('zh')?'无法核实此版本或页面。请重新选择版本，或查阅文本目录。':'Cannot verify the version or page. Select a version or use the text catalog.';
});
