import {stringify} from './binding.mjs';

export const esc = v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const code = v=>`<code>${esc(v)}</code>`;
export const refText = r=>r.input+(r.segments||[]).map(s=>'['+JSON.stringify(s)+']').join('');
export const typed = t=>{
  if(Array.isArray(t))return typed(t.find(x=>x!=='null'));
  if(typeof t!=='string')return t;
  if(t.endsWith('?'))return typed(t.slice(0,-1));
  if(t.endsWith('[]'))return {type:'array',items:t.slice(0,-2)};
  return {type:t};
};
export const typeName = t=>Array.isArray(t)?t.map(typeName).join(' | '):
  typeof t==='string'?t:t.type==='array'?typeName(t.items)+'[]':t.type==='enum'?t.symbols.join(' | '):t.type;
// Presentation only. Nullability is a property of the CWL type, not of a task.
export const allowsNull = type=>Array.isArray(type)?type.includes('null'):
  typeof type==='string'&&type.endsWith('?');
export function displayType(type,t,role){
  if(Array.isArray(type)&&type.filter(x=>x!=='null').length!==1)return t('复合类型','Union');
  const a=typed(type);
  switch(a?.type){
    case 'array': return displayType(a.items,t,role)+t('列表',' list');
    case 'File': return t('文件','File');
    case 'Directory': return t('目录','Directory');
    case 'boolean': return t('开关','Boolean');
    case 'int': return t('整数','Integer');
    case 'long': return t('长整数','64-bit integer');
    case 'float': return t('浮点数','Float');
    case 'double': return t('双精度数','Double');
    case 'record': return t('结构化记录','Record');
    case 'enum': return t('单选','Choice');
    case 'string':
      if(role==='input-path')return t('输入路径','Input path');
      if(role==='output-path')return t('输出路径','Output path');
      if(role==='directory-path')return t('目录路径','Directory path');
      return t('文本','Text');
    default: return t('其他类型','Other');
  }
}
export const inputType=(i,t)=>displayType(i.type,t,i['taffish:inputRole']);
export function typeDetails(i,t){
  const raw=typeof i.type==='string'?i.type:stringify(i.type);
  return code(i.id??i.name)+' · '+code(raw)+(allowsNull(i.type)?
    '<p>'+t('类型允许 null，当前用法仍可能要求填写。','The type allows null. The selected task may still require a value.')+'</p>':'');
}
export const label = i=>{
  const cli=i['taffish:cli'];
  const spellings=[cli?.long,cli?.short].filter(x=>typeof x==='string');
  const prefix=i.inputBinding?.prefix;
  return spellings.join(' / ') || (prefix && prefix!=='--' && prefix!=='-'? prefix:i.id??i.name);
};
export const originLabel = (p,t)=>{
  const {origin,dispatch}=p['taffish:form'].entry;
  return ({upstream:t('上游命令','Upstream'),'taffish-wrapper':t('包装命令','Wrapper'),'taffish-native':t('自研命令','Native')})[origin]
    +' · '+({flow:t('工作流','Flow'),host:t('宿主机','Host'),program:t('程序','Program')})[dispatch];
};
export function valueHint(i) {
  return i.doc?.match(/^Value:\s*(.*)$/m)?.[1]||'';
}
export function param(i,t){
  const {fields}=typed(i.type), children=fields??typed(typed(i.type).items??'').fields;
  return `<div class="param"><h4>${code(label(i))} ${esc(i.label)}</h4>
    <div class="tags">${t('CWL 类型与标识','CWL type and ID')}: ${typeDetails(i,t)} ${Object.hasOwn(i,'default')?code('CWL default: '+stringify(i.default)):''} ${esc(i['taffish:inputRole'])}</div>
    <p class="lines" lang="en">${esc(i.doc)}</p>
    ${i['taffish:choices']?code(stringify(i['taffish:choices'])):''}
    ${(children||[]).map(f=>param(f,t)).join('')}</div>`;
}
export const formOf = p=>p['taffish:form'];
export const actions=(p)=>formOf(p).scenarios;
export const route = (p,s)=>'#use/'+p.id.slice(1)+'/'+s.key;
export const trans = lang=>(zh,en)=>lang==='zh'?zh:en;
export function interaction(s,t){
  const req=s.interaction?.requires;
  return req===undefined?t('交互要求未说明','Interaction unspecified'):req.length?req.join(' + '):t('无需额外交互','No extra interaction');
}
