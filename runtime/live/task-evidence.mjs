// Local evidence for retrieval, not a change to CWL or a binding guarantee.
// Keep support (formats, objects) separate from asserted actions.
const clean=value=>String(value??'').normalize('NFKC').toLowerCase().trim();
const words=value=>clean(value).replace(/[._/-]+/g,' ').replace(/\s+/g,' ').trim();
const negative=/\b(?:without|instead of|rather than|excluding|disabl\w*|skip(?:s|ped|ping)?|not|never|no|cannot|avoid|unsupported|unavailable|doesn['’]t)\b.*$/i;
export const positive=value=>clean(value).split(/(?:[;!\n]|\.(?=\s|$))\s*/).map(t=>t.replace(negative,'').trim()).filter(Boolean);
const list=x=>Array.isArray(x)?x:x==null?[]:[x];
const keyWords=x=>words(String(x||'').replace(/([a-z])([A-Z])/g,'$1 $2'));
const literals=x=>list(x).flatMap(y=>typeof y==='string'?[y]:typeof y?.resourceHint==='string'?[y.resourceHint]:[]);
const exampleFormat=t=>clean(t).replace(/\.(?:fa|fna|faa)(?=\.|\s|$)/g,' fasta ').replace(/\.fq(?=\.|\s|$)/g,' fastq ');
export function evidenceFor(p,s){
  const form=p['taffish:form']??{};
  const names=[p.id?.replace(/^#/,''),...list(p.baseCommand).filter(t=>!/^taf-/.test(t)),...list(form.aliases)];
  const command=[...new Set(names.filter(n=>typeof n==='string').map(keyWords).filter(Boolean))].join(' ');
  const refs=new Set((s.inputs||[]).map(r=>r.input));
  const params=(p.inputs||[]).filter(i=>refs.has(i.id));
  const outputs=new Set((s.results||[]));
  const selected=(form.results||[]).filter(r=>outputs.has(r.key));
  const result=selected.flatMap(r=>[r.label,...positive(r.doc)]).filter(Boolean).map(words).join(' ');
  const ins=[],outs=[],options=[],samples=[],given=new Map();
  for(const ex of s.examples||[]){
    for(const {ref,value} of ex.values||[]){
      if(!refs.has(ref?.input)||value===false||value==null)continue;
      const vals=literals(value);
      if(!given.has(ref.input))given.set(ref.input,[]);
      given.get(ref.input).push(...vals);
    }
    samples.push(...positive(ex.doc).slice(0,1));
  }
  const external=['required','optional'].includes(s.context?.stdin)||p.stdin;
  if(external)ins.push(s.context?.doc,p['taffish:streams']?.stdin?.formatHint);
  for(const i of params){
    const role=i['taffish:inputRole']||'';
    const text=[i.label,keyWords(i.id),positive(i.doc)[0]?.replace(/^purpose:\s*/,'')].join(' ');
    const values=given.get(i.id);
    const explicit=role.startsWith('output-')||/^(?:output|destination|save|write)\b/i.test(i.label||'');
    const source=role.startsWith('input-')||/\b(?:input|source|read from|incoming|matching|explicit|supply|provide)\b/i.test(text);
    // Optional parameter prose is never an instruction to perform its action.
    if(explicit||source){
      (explicit?outs:ins).push(i.label,keyWords(i.id),...(values??[]).map(exampleFormat));
    }
    if(values)options.push(keyWords(i.id),i.label,...values.filter(v=>/^[a-z0-9_-]{1,48}$/i.test(v)).map(keyWords));
  }
  return {command,body:positive(s.doc),example:samples.join(' '),option:words(options.join(' ')),
    source:words(ins.join(' ')),output:words(outs.join(' ')),result,role:words(selected.map(r=>r.label).join(' '))};
}
