// URLs retain version, command and reading state across direct loads and history.
export const valid=s=>typeof s==='string'&&/^[a-z0-9][\w.+-]*$/i.test(s);
const parts=['index.html','help/index.html','help/commands/index.html','builder/index.html','flow-map/index.html'];
const names=['','help','commands','builder','flow-map'];
const url=value=>new URL(value,'https://preview.invalid/');
export function livePath(value){
  const u=url(value),m=u.pathname.match(/^\/(en|zh)\/apps\/([^/]+)\/([^/]+)\/(.*)$/);
  if(!m)return u.pathname+u.search+u.hash;
  const [,lang,app,version,part]=m,command=part.match(/^commands\/([^/]+)\/index\.html$/);
  if(!valid(app)||!valid(version)||!command&&!parts.includes(part))throw Error('Invalid app link '+value);
  const q=new URLSearchParams({app,version});
  if(command)q.set('command',command[1]);else if(parts.indexOf(part))q.set('view',names[parts.indexOf(part)]);
  for(const [k,v] of u.searchParams)if(!q.has(k))q.set(k,v);
  return '/'+lang+'/app.html?'+q+u.hash;
}
export function route(value){
  const u=url(value),q=u.searchParams,lang=u.pathname.match(/^\/(en|zh)\/app\.html$/)?.[1];
  const app=q.get('app'),version=q.get('version'),c=q.get('command'),view=q.get('view');
  if(!lang||!valid(app)||!valid(version)||c!==null&&(!valid(c)||view!==null)||view!==null&&!names.includes(view))throw Error('Unknown version or page');
  const part=c?'commands/'+c+'/index.html':parts[names.indexOf(view||'')];
  return {app,version,part,lang,base:'/'+lang+'/apps/'+app+'/'+version+'/'+part};
}
export function virtualPath(value){
  const u=url(value);
  return u.pathname.endsWith('/app.html')?route(u).base:u.pathname;
}
export function rewrite(body,base){
  return body.replace(/(?:href|data-css|data-source)="([^"]*)"/g,(whole,rel)=>{
    if(/^https?:|^#|^mailto:|^\.\.\/assets\//.test(rel))return whole;
    const u=new URL(rel.replaceAll('&amp;','&'),url(base));
    if(u.origin!=='https://preview.invalid')throw Error('Unexpected link');
    const target=u.hash==='#reproduce'&&/^\/(en|zh)\/apps\/[\w.+-]+\/[\w.+-]+\/$/.test(u.pathname)
      ? u.pathname+u.hash : livePath(u);
    return whole.slice(0,whole.indexOf('"')+1)+target.replaceAll('&','&amp;')+'"';
  });
}
