// Share rendered text, never infer that two CWLs, bindings or approvals match.
// Within a single App intern identical terminal sheets first. Then a parent
// may be shared only if every outbound fact link is also identical & interned.
import assert from 'node:assert/strict';
import {sha} from '../common.mjs';
import {CAP,size} from './text.mjs';
import {emitLookup} from './identity.mjs';

function dataLines(text,change){
  return text.split('\n').map(line=>line.startsWith('    ')?line:change(line)).join('\n');
}
function shareBody(raw,id,primary){
  const lines=raw.split('\n');
  const pos=lines[1]===''?2:1;
  assert.equal(lines[pos],id);
  lines.splice(pos,1);
  if(primary){
    assert(lines[1].startsWith('[Version, CWL & evidence]('));
    lines.splice(1,1);
  }
  return dataLines(lines.join('\n'),line=>line
    .replace(/^\[Command\]\([\w+.-]+\.md\) · \[Version\]\(\.\.\/index\.md\) · /,'')
    .replace(/^\[Version\]\(\.\.\/index\.md\) · /,''));
}

export function pack(app,rows,write){
  let saved=0,groups=0,entries=0;
  const indexes=rows.map(({r,files})=>({
    r,files,primary:new Set(r.commands.map(c=>c.slug+'.md')),
    id:[r.key,r.item.profile,'rev '+r.item.revision,r.item.status,r.item.sha256].join(' · '),
    refs:new Map()
  }));
  // Do not use a different version's page as fallback. Merge only exact,
  // same-profile, same-status projections. No version-specific Flow edges.
  for(const main of [false,true]){
    const buckets=new Map();
    for(const row of indexes){
      const {r,files,primary,id}=row;
      if(!r.v.help||r.v.resolved?.length)continue;
      for(const [file,raw] of files){
        if(primary.has(file)!==main)continue;
        // Continuations use local sibling links; keep the chain together.
        if(/\.more\d+\.md$/.test(file)||raw.includes('[Next]('))continue;
        const body=shareBody(raw,id,main);
        let standalone=true;
        dataLines(body,line=>{
          for(const [,href] of line.matchAll(/\]\(([^)]+)\)/g))
            if(!/^\.\.\/\.\.\/read\/[a-f0-9]{24}\.md$/.test(href))standalone=false;
          return line;
        });
        if(!standalone)continue;
        const key=JSON.stringify([r.item.profile,r.item.status,file,body]);
        if(!buckets.has(key))buckets.set(key,[]);
        buckets.get(key).push({row,file,body,raw});
      }
    }
    for(const [key,group] of buckets){
      if(group.length<2)continue;
      const {row:{r:{item}},body}=group[0];
      const id=sha(key).slice(0,24)+'.md';
      const edition=group.map(({row:{r:{v,item:i}},file})=>{
        const target=main?'commands/'+file:'index.md';
        return '['+v.version+'](../'+v.version+'/'+target+') r'+i.revision+' '+i.sha256;
      });
      const stamp=[app+' · '+item.profile+' · '+item.status+' · match edition and SHA-256:',...edition].join('\n');
      const text=dataLines(body,line=>line.replaceAll('](../../read/','](')).replace('\n','\n'+stamp+'\n');
      const pointer=raw=>raw.split('\n').slice(0,3).join('\n')+
        '\n\n[Read command](../../read/'+id+') — uses, checks and parameters. Match this edition and digest.\n';
      // Keep Beacon's sharing decision independent of optional root hints.
      const hint=
        'Same destination from this build’s root: /ai/'+app+'/read/'+id+' (keep any mirror prefix).\n';
      const gain=group.reduce((n,g)=>n+size(g.raw)-(main?size(pointer(g.raw)):0),0)-size(text);
      if(gain<200+(main?0:70*group.length)||size(text)>CAP)continue;
      write('ai/'+app+'/read/'+id,text);
      for(const {row,file,raw} of group){
        if(main){
          const base=pointer(raw),extra=size(base+hint)<=CAP?hint:'';
          row.files.set(file,base+extra);
          saved-=size(extra);
        }
        else{
          row.refs.set(file,'../../read/'+id);
          assert(row.files.delete(file));
        }
      }
      saved+=gain;groups++;
      if(main)entries+=group.length;
    }
    if(!main)for(const {files,refs} of indexes){
      if(!refs.size)continue;
      for(const [name,old] of files){
        const body=dataLines(old,line=>line.replace(/\]\(([\w.+-]+\.md)\)/g,(all,f)=>refs.has(f)?']('+refs.get(f)+')':all));
        saved-=size(body)-size(old);
        files.set(name,body);
      }
    }
  }
  for(const {r,files,refs} of indexes){
    emitLookup(r,refs,write);
    for(const [name,body] of files)write('ai/'+r.key+'/commands/'+name,body);
  }
  return {saved,groups,entries};
}
