/* App identity is distinct from full-text evidence. No catalog or network needed. */
(()=>{
  'use strict';
  const norm=s=>String(s??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');
  const tokens=s=>norm(s).split(' ').filter(Boolean);
  function parse(q){
    const text=norm(q);
    // The entire revision is part of the identity. "app 2" or "app stats"
    // are still keyword queries; never guess a packaging revision.
    const m=/^([a-z0-9][\w.+-]*?)(?:-v| v?)(\d[\w.+-]*-r\d+)$/u.exec(text);
    return {name:(m?m[1]:text).replace(/^taf-(?=\S)/u,''),version:m?.[2]||''};
  }
  function target(query,app,command){
    const {name,version}=parse(query);
    return version&&name&&(name===norm(app)||name===norm(command).replace(/^taf-/,''))?version:'';
  }
  function identity(query,app,command,versions=[]){
    const q=norm(query),a=norm(app),c=norm(command);
    if(!q)return 0;
    if(q===a||q===c)return 4;
    const {name,version}=parse(q);
    if(version)return target(q,a,c)&&versions.some(v=>norm(v)===version)?4:0;
    if(!name)return 0;
    if(name===a)return 4;
    if(a.startsWith(name)||c.startsWith(q))return 3;
    return a.includes(name)||c.includes(q)?2:0;
  }
  // Reader rows belong to one command. Intersect all query terms inside
  // that pair, never across siblings or versions. CLI flags retain case.
  function field(title,body,flags=''){
    const raw=String(title).normalize('NFKC'),head=norm(raw);
    const words=head.split(/\s+/u);
    const opts=(raw+' '+flags).normalize('NFKC').split(/\s+/u).filter(x=>x.startsWith('-'));
    return {head,words,opts,body:norm(body)};
  }
  function reader(query){
    const terms=[...new Set(query.normalize('NFKC').trim().split(/\s+/u).filter(Boolean))];
    const parts=terms.map(x=>({key:norm(x),flag:/^--?[a-z0-9]/i.test(x)?x:''}));
    function grade(f,{key,flag}){
      if(flag){
        if(f.opts.includes(flag))return 8;
        return flag.startsWith('--')&&f.opts.some(x=>x.startsWith(flag))?5:0;
      }
      if(f.head===key||f.words.includes(key))return 8;
      if(f.words.some(w=>w.startsWith(key)))return 6;
      if(f.head.includes(key))return 4;
      return f.body.includes(key)?1:0;
    }
    return (command,row)=>{
      let total=0;
      for(const term of parts){
        const a=grade(command,term),b=row?grade(row,term):0;
        if(!a&&!b)return -1;
        total+=Math.max(a,b)*2+(a===8?1:0);
      }
      return total;
    };
  }
  // The task dictionary is shared with home, browse and the lexicon. Restrict
  // its output to the given release, and check literal flags on the same row.
  function scoped(raw,intent){
    const parts=String(raw).normalize('NFKC').trim().slice(0,180).split(/\s+/u);
    const flag=t=>/^--?[a-z0-9]/i.test(t);
    const task=intent?.parse(parts.filter(t=>!flag(t)).join(' '))||null;
    const flags=parts.filter(flag);
    const literal=reader((task?flags:parts).join(' '));
    function match(command,row,facts=[]){
      const value=literal(command,row);
      if(!task||value<0)return value;
      let best=-1;
      for(const fact of facts)best=Math.max(best,intent.score(task,fact));
      return best<0?-1:best+value;
    }
    return {task,match,flags};
  }
  const api=Object.freeze({norm,tokens,parse,target,identity,field,reader,scoped});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.HubRank=api;
})();
