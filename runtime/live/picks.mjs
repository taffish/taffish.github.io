// Editorial shortcuts from the current description. Never change the original
// order of the full guide or the entries offered to machine readers.
import {reference,diagnostic} from './use-role.mjs';

export const guideLimit=8;
const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
function item(c,u,index){
  const {s}=u, label=norm(s.label||s.key);
  const ref=reference(s,c.p);
  // Prefer a complete, basic example and the first formulation of the task.
  // A variant remains searchable; it just competes for less initial space.
  const family=(u.facts??[]).find(([k,n])=>k!=='lookup'&&n>=100)?.[0]||
    label.match(/^[a-z]+/)?.[0]||s.kind;
  const variant=/\b(?:overwrite|replace (?:an? )?existing|disable|omit(?:ting)?|negative switch|dry.run|instead|through a pipe|standard output|pass.through)\b/.test(label);
  const weight=(s.level==='basic'?32:0)+(s.examples?.some(e=>e.completeness==='complete')?14:0)+
    (index===0?10:0)+(s.inputs?.length?4:0)+(s.context?.stdin==='unused'?2:0)-
    (s.interaction?.requires?.length?5:0)-(s.kind==='service'?13:0)-
    (variant?26:0)-(s.kind==='preview'?27:s.kind==='navigation'?30:s.kind==='query'?6:0);
  return {c,u,label,kind:s.kind,family,weight,ref};
}
export function picks(book,limit=guideLimit){
  const rows=book.commands.flatMap(c=>c.uses.map((u,i)=>item(c,u,i)));
  const eligible=rows.filter(a=>!diagnostic(a.u.s));
  const substantive=eligible.filter(a=>!a.ref);
  // A reference-only entry is still a complete book. Avoid padding a short
  // selection with help flags when there are real tasks.
  const pool=substantive.length?substantive:eligible;
  const chosen=[],seen=new Set(),counts=new Map();
  const n=k=>counts.get(k)||0;
  while(chosen.length<limit){
    let best,top=-Infinity;
    for(const a of pool){
      if(seen.has(a))continue;
      const score=a.weight-24*n(a.c)-38*n('label:'+a.label)-13*n('family:'+a.family)-
        4*n('kind:'+a.kind)+
        (n('kind:'+a.kind)===0?9:0);
      if(score>top){top=score;best=a;}
    }
    if(!best)break;
    const {c,u,label,family,kind}=best;
    chosen.push({c,u});seen.add(best);
    for(const k of [c,'label:'+label,'family:'+family,'kind:'+kind])counts.set(k,n(k)+1);
  }
  return chosen;
}
