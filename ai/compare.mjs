import {taskHints,facets,comparisonFacts} from '../portal/search.mjs';
import {block,plain,splitItems,CAP,size} from './text.mjs';
import assert from 'node:assert/strict';

// Publish only compact leads. Release-specific evidence stays in its book.
const short=x=>Array.from(plain(x)).slice(0,200).join('');
const notice='Mentions only: the format may refer to input or output. Results are conditional. These methods are not necessarily interchangeable. Check this edition and its input rules. Entry write risks are not evaluated here. References, platforms and smoke checks are not proof of execution for a use.';
export function compare(apps,write){
  const lists=new Map();
  for(const [app,group] of [...apps].sort(([a],[b])=>a.localeCompare(b,'en'))){
    for(const {v,item,commands} of group){
      for(const {p,uses} of commands)for(const {s} of uses){
        const h=taskHints(p,s);
        if(!h.formats.length||!h.actions.length)continue;
        const detail=[v.kind,item.status,item.profile,item.revision&&'rev '+item.revision,
          v.platform?.length?'image: '+v.platform.join(', '):null,
          v.dependencies?.length?'dependencies: '+v.dependencies.length:null,
          v.raw?.smoke?.status?'Index smoke: '+v.raw.smoke.status:null].filter(Boolean).join(' · ');
        for(const fmt of h.formats){
          const {source,input,output,risks,scope,basis}=comparisonFacts(h,fmt);
          const hint=[short(p.id)+' / '+short(s.key)+': '+short(s.label),'stdin: '+input,
            'possible results: '+output,'scope: '+scope].join(' · ');
          const support='Mention: '+source+' · Entry write risks: '+risks+' · '+basis;
          const row='- ['+app+'](../'+app+'/index.json) · ['+v.version+'](../'+app+'/'+v.version+'/index.md)\n'+block(short(detail)+'\n'+plain(hint)+'\n'+plain(support));
          for(const action of h.actions){
            const id=fmt+'-'+action;
            if(!lists.has(id))lists.set(id,[]);
            lists.get(id).push(row);
          }
        }
      }
    }
  }
  const index=['# Task comparisons · 按任务比较','[Start](../../llms.txt)',notice];
  for(const id of [...lists.keys()].sort()){
    const [format,action]=id.split('-');
    const [,zh,en]=facets.find(f=>f[0]===action);
    const label=format.toUpperCase()+' · '+en+' / '+zh;
    const rows=lists.get(id),parts=splitItems(rows,11500);
    const path=i=>id+(i?'.'+(i+1):'')+'.md';
    index.push('- ['+label+']('+path(0)+') · '+rows.length+' use records');
    parts.forEach((chunk,i)=>{
      const next=i+1<parts.length?' · [Next]('+path(i+1)+')':'';
      write('ai/compare/'+path(i),'# '+label+' · '+(i+1)+'/'+parts.length+
        '\n\n[Tasks](index.md)'+next+'\n\n'+notice+'\n\n'+chunk.join('\n'));
    });
  }
  const start=index.join('\n\n')+'\n';
  assert(size(start)<=CAP);
  write('ai/compare/index.md',start);
}
