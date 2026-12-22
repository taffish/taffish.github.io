// The editor spells terminal drafts, not a replacement CWL interpreter.
// Model identity and binding results come only from the digest-checked document.
import {bind} from './binding.mjs';
import {typed} from './shared.mjs';
export const modes=['raw','outer-double','outer-single','inner-single','inner-double'];
const sq=s=>"'"+s.replaceAll("'","'\"'\"'")+"'";
const dq=s=>'"'+s.replace(/\$\{[A-Za-z_]\w*\}|\$[A-Za-z_]\w*|["\x60\\$]/gu,
  x=>x.length===1?'\\'+x:x)+'"';
export function quote(text,mode='raw'){
  if(typeof text!=='string'||/[\x00\r\n\uD800-\uDFFF]/u.test(text))throw Error('invalid word');
  switch(mode){
    case 'raw':return text;
    case 'outer-double':return dq(text);
    case 'outer-single':return sq(text);
    case 'inner-single':return sq(sq(text));
    case 'inner-double':return sq(dq(text));
    default:throw Error('unknown quote mode');
  }
}
export function scope(i){
  const b=i.inputBinding,a=typed(i.type),item=a.type==='array'?typed(a.items):a;
  if(item.type==='record')return 'record';
  if(!b||item.type==='boolean')return 'none';
  if(a.type!=='array')return 'one';
  return b.itemSeparator||b.valueFrom?.startsWith('$(tf_csv')?'joined':'items';
}
const cmp=(a,b)=>(a.row??a.pos)-(b.row??b.pos)||a.pos-b.pos||(a.name<b.name?-1:a.name>b.name?1:0);
const check=b=>{if(!b)throw Error('mapping');};
const slot=(id,index='',leaf='')=>JSON.stringify([id,String(index),leaf]);
export const modeFor=(d,id,index='',leaf='')=>d.quotes?.get(slot(id,index,leaf))??'raw';
export function choose(d,id,index,leaf,mode){
  check(modes.includes(mode));
  (d.quotes??=new Map()).set(slot(id,index,leaf),mode);
}

// Row positions must move with the value, including identical/blank rows.
// A replacement drops only the quote preferences for replaced fields.
export function follow(d,p,s,id,op,n) {
  if(op==='reset'||op==='adopt')d.quotes=new Map();
  if(op==='reset'){d.terminal=null;d.showArgs=false;}
  if(!d.quotes?.size)return;
  const replaced=new Set(op==='merge'?s.examples[n].values.map(v=>v.ref.input):
    ['omit','null','empty','suggest','record-edit'].includes(op)?[id]:[]);
  const next=new Map();
  for(const [k,v] of d.quotes){
    const [field,index]=JSON.parse(k);
    if(replaced.has(field))continue;
    if(field!==id||index===''||!['up','down','remove'].includes(op)||
       scope(p.inputs.find(i=>i.id===id))!=='items'){next.set(k,v);continue;}
    let j=Number(index);
    if(op==='remove'){
      if(j===n)continue;
      if(j>n)j--;
    }else{
      const target=n+(op==='down'?1:-1);
      j=j===n?target:j===target?n:j;
    }
    next.set(slot(id,j),v);
  }
  d.quotes=next;
}
// Preserve the binding's own pieces. Never infer identities by looking up
// token text: two unrelated values can be equal or different from their label.
function pieces(p,r){
  const all=[];
  function add(id,def,cell,row){
    if(!cell?.emitted)return;
    check(Array.isArray(cell.words)&&cell.words.length);
    const name=def.name??id;
    all.push({id,name,row,def,pos:def.inputBinding.position??0,words:cell.words});
  }
  for(const i of p.inputs){
    const id=i.id, cell=r.bound.inputs[id];
    if(!cell?.emitted)continue;
    if(scope(i)!=='record'){add(id,i,cell);continue;}
    const a=typed(i.type),rows=a.type==='array';
    const record=rows?typed(a.items):a;
    if(!rows)for(const leaf of record.fields)add(id,leaf,cell.fields[leaf.name]);
    else cell.value.forEach((value,row)=>{
      // Reuse the exact scalar-record binder solely to locate repeated leaves.
      const part=bind({baseCommand:p.baseCommand,inputs:[{id,type:record}]},{[id]:value});
      check(part.binding==='bound');
      for(const leaf of record.fields)add(id,leaf,part.inputs[id].fields[leaf.name],row);
    });
  }
  const sorted=all.sort(cmp);
  const words=p.baseCommand.concat(sorted.flatMap(x=>x.words));
  check(words.length===r.words.length&&words.every((w,i)=>w===r.words[i]));
  return sorted;
}

function split(piece){
  const {id,def,row,words}=piece, b=def.inputBinding;
  const prefix=b.prefix??'', attached=!!prefix&&b.separate===false;
  const kind=scope(def);
  if(kind==='none'){check(words.length===1&&words[0]===prefix);return [{fixed:prefix}];}
  const items=[];
  let values=words;
  if(attached){
    check(words.length===1&&words[0].startsWith(prefix));
    values=[words[0].slice(prefix.length)];
  }else if(prefix){
    check(words[0]===prefix);
    items.push({fixed:prefix});
    values=words.slice(1);
  }
  check(values.length>0&&(kind==='items'||values.length===1));
  for(const [j,word] of values.entries()){
    let text=word;
    if(b.valueFrom&&b.valueFrom!=='$(tf_csv_v1(self))'){
      // Undo just the canonical *inner* wrapper for the separate shell editor.
      // Keep CSV and every literal quote inside it. Never rewrite report.words.
      text=word.slice(1,-1).replaceAll("'\"'\"'","'");
      check(sq(text)===word);
    }
    items.push({id,text,index:kind==='items'?j:row??'',leaf:def.name??'',attached:attached?prefix:''});
  }
  return items;
}

const safe=/^[A-Za-z0-9_@%+=:,./-]+$/u;
const name=/^[A-Za-z0-9][A-Za-z0-9._+-]*$/u;
export const plainLine=line=>typeof line==='string'&&!!line.trim()&&!/[\x00-\x1f\x7f\uD800-\uDFFF\u2028\u2029]/u.test(line);
export function terminal(app,p,d,r){
  const notes=new Set(), fields=new Set(),records=[];
  const block=(why)=>({text:'',copy:false,notes:[why],fields:[],records:[]});
  if(!r.words||!r.bindingComplete||!r.complete||r.state!=='preview'||r.collisions.length)return block('check');
  try{
    check(p.baseCommand[0]===app.command&&name.test(app.appName)&&name.test(app.command)&&
      /^taf-/.test(app.command)&&name.test(app.version)&&/-r[1-9]\d*$/u.test(app.version));
    const launcher=app.command+'-v'+app.version;
    check(launcher.length<=255);
    // Static words are data, never executable shell operators.
    const fixed=x=>{
      if(safe.test(x))return x;
      check(plainLine(x)&&!/[;&|<>\x60]|\$\(/u.test(x));
      return quote(x,'inner-single');
    };
    const out=[launcher,...p.baseCommand.slice(1).map(fixed)];
    for(const arg of pieces(p,r).flatMap(split)){
      if(arg.fixed!==undefined){out.push(fixed(arg.fixed));continue;}
      const {id,text,index,leaf,attached}=arg;
      check(!attached||safe.test(attached));
      if(leaf)records.push(arg);
      const mode=modeFor(d,id,index,leaf);
      const ref=()=>fields.add(id+(index===''?'':'['+(Number(index)+1)+']')+(leaf?'.'+leaf:''));
      // No evaluation. An unquoted value can split a word or add operators.
      // Bare named variable references deliberately remain visible to the author.
      if(/[\x00-\x1f\x7f\u2028\u2029]/u.test(text)){
        notes.add('control');ref();
      }else if(mode!=='inner-single'){
        const clean=text.replace(/\$\{[a-zA-Z_]\w*\}|\$[a-zA-Z_]\w*/gu,'VAR');
        if(clean!==text)notes.add('variable');
        if(mode==='raw'&&(!text||/[\s"'\\\x60$*?;&|<>()[\]{}!~#]/u.test(clean))){
          notes.add('raw');ref();
        }else if(mode.startsWith('outer-')&&/[\x60;&|<>]|\$\(/u.test(clean)){
          notes.add('unsafe');ref();
        }else if(mode.startsWith('outer-')&&(!text||/[\s"'\\$*?()[\]{}!~#]/u.test(clean))){
          notes.add('outer');
        }
      }
      const value=quote(text,mode);
      out.push(attached+value);
    }
    if(r.stdin==='external')notes.add('external');
    if(p.stdin)notes.add('internal');
    if(Object.keys(r.capture).length)notes.add('capture');
    if(r.scope!=='guided')notes.add('custom');
    const copy=!['raw','control','unsafe','internal'].some(x=>notes.has(x));
    return {text:out.join(' '),copy,notes:[...notes],fields:[...fields],records};
  }catch{
    return block('mapping');
  }
}
