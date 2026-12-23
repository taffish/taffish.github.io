import assert from 'node:assert/strict';
import {stringify as exact} from '../runtime/v1/binding.mjs';
import {refText} from '../runtime/v1/shared.mjs';
export const size = Buffer.byteLength;
export const CAP = 16 * 1024;
export const lines = xs=>xs.filter(x=>typeof x==='string'&&x.length).join('\n');
// Only the renderer makes links. Untrusted prose/values go inside indented blocks.
// Do not re-serialize through native JS Number or trim the contents of strings.
export const plain = value => String(value??'').replace(/[\r\n\t]/g,' ').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'�');
export const title = s=>plain(s).replace(/[\\<>\[\]*~`]/g,'\\$&');
export const block = s=>s?'\n    '+String(s).replace(/\r\n?|\n/g,'\n    ')+'\n':'';
const compact=x=>typeof x==='string'?x:exact(x);
const refs=xs=>xs?.map(refText).join(', ')||'none';
const when=x=>x?' if '+expr(x):'';
const prefix=x=>x.when?'when '+expr(x.when)+': ':'';
const phrase=(op,values)=>op+'('+values.join(', ')+')';
// A lossless notation for common predicates, never a second evaluator.
// Branches outside this display subset keep the original structured expression.
export function expr(x){
  const {op,arg,args,ref,refs:many,value,min,max,index}=x;
  if(Object.keys(x).some(k=>!['op','arg','args','ref','refs','value','min','max','index'].includes(k)))return exact(x);
  if(op==='not')return 'not('+expr(arg)+')';
  if(op==='all'||op==='any'){
    if(op==='any'&&args.length>2&&args.every(a=>a.op==='eq'&&exact(a.ref)===exact(args[0].ref)&&Object.keys(a).length===3))
      return refText(args[0].ref)+' in '+exact(args.map(a=>a.value));
    return phrase(op,args.map(expr));
  }
  if(many)return phrase(op,many.map(refText));
  if(!ref)return exact(x);
  const name=refText(ref);
  if(op==='count')return 'count('+name+') in ['+(min===undefined?'0':exact(min))+', '+(max===undefined?'∞':exact(max))+']';
  if(op==='itemEquals')return name+'['+exact(index)+'] = '+exact(value);
  const cmp={eq:'=',ne:'!=',gt:'>',ge:'>=',lt:'<',le:'<='}[op];
  if(cmp)return name+' '+cmp+' '+exact(value);
  if(['defined','supplied','emitted','contains'].includes(op))return phrase(op,value===undefined?[name]:[name,exact(value)]);
  return exact(x);
}
export const rule=r=>{
  assert(['error','warning'].includes(r.severity));
  return (r.severity==='error'?'Must hold · ':'Advisory · ')+r.key+': '+prefix(r)+expr(r.assert)+' — '+r.doc;
};
export function stdinNote(p){
  if(!p.stdin)return null;
  const key=/^\$\(inputs\.([^.]+)\.path\)$/.exec(p.stdin)?.[1];
  const field=key&&p.inputs.find(i=>i.id===key);
  if(!field)return 'CWL stdin: '+p.stdin+' (inspect the original mapping; do not assume an external pipe).';
  return 'CWL stdin ← '+key+'.path (file redirection'+(field.inputBinding?'':', not an argv operand')+'). External stdin refers only to a separate stream.';
}
export const paramBrief=i=>{
  const cli=i['taffish:cli']||{},p=i.inputBinding?.prefix;
  const names=[...new Set([cli.long,cli.short,...cli.aliases??[]].filter(Boolean))];
  if(!names.length&&p&&p!=='-'&&p!=='--')names.push(p);
  return [i.id,...names,compact(i.type),Object.hasOwn(i,'default')?'CWL default='+exact(i.default):''].filter(Boolean).join(' ');
};
export const paramDetail=i=>lines([
  paramBrief(i)+(i.label&&i.label!==i.id?' — '+i.label:''),
  i.doc,i['taffish:nativeDefault']?.doc,
  i['taffish:choices']&&'Choices: '+exact(i['taffish:choices']),
  i.secondaryFiles&&'Companions: '+exact(i.secondaryFiles)
]);
export const result=r=>lines([r.key+' · '+[r.kind,r.quantity,r.output&&'port='+r.output,r.pathFrom&&'path='+refText(r.pathFrom)].filter(Boolean).join(' ')+when(r.when)+': '+r.doc]);
export const effect=r=>'Risk '+r.key+': '+r.kind+(r.target?' '+refText(r.target):'')+when(r.when)+' — '+r.doc;
export const gap=g=>[g.area+'/'+g.impact,g.key,...['refs','uses','slots','results'].filter(k=>g[k]).map(k=>k+'='+exact(g[k]))].join(' ')+when(g.when)+': '+g.doc;
const example=(x,scene)=>lines([
  'Example '+x.key+' ('+x.completeness+'): '+(x.values.map(e=>refText(e.ref)+'='+exact(e.value)).join('; ')||'(no values)'),
  x.context?.stdin?.provided?'External stdin: '+(x.context.stdin.sourceHint??'provided'):(scene.context.stdin==='unused'?null:'External stdin: no'),
  x.doc===scene.doc?null:x.doc
]);
export function scenario(s,p,includeAll=true){
  const all=s.inputs.length===p.inputs.length&&s.inputs.every((r,i)=>r.input===p.inputs[i].id&&!r.segments);
  const selected=includeAll?s.examples:[s.examples?.find(x=>x.completeness==='complete')??s.examples?.[0]].filter(Boolean);
  const details=lines([
    s.doc,'stdin: '+s.context.stdin+(s.context.doc?' — '+s.context.doc:''),
    s.interaction?.requires?.length?'Requires: '+s.interaction.requires.join(', '):null,
    s.interaction?.doc,
    'Inputs: '+(all?'all listed parameters':refs(s.inputs)),
    s.common?.length?'Common: '+refs(s.common):null,
    ...(s.rules??[]).map(rule),
    ...(selected??[]).map(x=>example(x,s)),
    'Result keys: '+(s.results?.join(', ')||'none declared')
  ]);
  return '## '+title(s.label)+' · '+title(s.key)+' · '+title(s.kind)+' · '+s.inputScope+'\n'+block(details);
}
// Keep links and records atomic by default. Only callers that paginate the
// contents of an oversized record separately may request a singleton for it.
export function splitItems(items,budget,{isolateLarge=false}={}){
  const groups=[];let part=[],count=0;
  for(const item of items){
    const n=size(item);
    assert(isolateLarge||n<=budget,'Single record too large ('+n+'): '+item.slice(0,82));
    if(part.length&&count+n+part.length>budget){groups.push(part);part=[];count=0}
    part.push(item);count+=n;
  }
  if(part.length)groups.push(part);
  return groups;
}

// Split a data line, not Markdown syntax. Prefer a complete clause, then a
// word boundary, finally a UTF-8 code point. Keep all delimiters and spaces.
function splitLine(line,budget){
  const bytes=Buffer.from(line),chunks=[];
  for(let start=0;start<bytes.length;){
    let end=Math.min(start+budget,bytes.length);
    if(end<bytes.length){
      while((bytes[end]&0xc0)===0x80)end--;
      const part=bytes.toString('utf8',start,end);
      const clause=Math.max(...['), ','], ','}, '].map(s=>part.lastIndexOf(s)));
      const cut=clause>=part.length/2?clause+2:part.lastIndexOf(' ');
      if(cut>=part.length/2)end=start+size(part.slice(0,cut));
    }
    chunks.push(bytes.toString('utf8',start,end));
    start=end;
  }
  return chunks;
}

export function noteParts(item,budget){
  if(size(item)<=budget)return [item];
  assert(budget>256,'Insufficient space for a continuation');
  return splitItems(item.split('\n'),budget-2,{isolateLarge:true}).flatMap(group=>{
    const text=group.join('\n');
    if(!text)return [];
    if(size(text)<=budget-2)return ['\n'+text+'\n'];
    const data=text.startsWith('    ')?text.slice(4):text;
    const chunks=splitLine(data,budget-160);
    return chunks.map((chunk,i)=>'\nLine fragment '+(i+1)+'/'+chunks.length+
      ' · Read all fragments as one line. Remove four indentation spaces; join without separators.\n'+block(chunk));
  });
}
