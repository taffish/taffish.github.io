// Hub's advanced input surface: immutable user snapshots, no task runner.
// All context values refer to a virtual workspace, never the host filesystem.
import {parseJSON,stringify,numberText} from './binding.mjs';
import {model} from './model.mjs';
import {adopt,draft,inspect} from './editor.mjs';
import {assess} from './engine.mjs';
import {read} from './reader.mjs';

const clone=x=>parseJSON(stringify(x));
const object=x=>!!x && typeof x==='object'&&!Array.isArray(x)&&numberText(x)===null;
const own=Object.hasOwn;
const forms=new Set(['assess','edit','replace','merge','adopt','restore','edit-text']);
const queries=new Set(['lookup','navigate','resolve','page','resume','inspect','audit','localize']);
const utf8=new TextEncoder();
export async function digest(text){
  const bytes=utf8.encode(text);
  if(!bytes.length||bytes.length>32*1024*1024||!text.isWellFormed())throw Error('Invalid source size or text');
  const buffer=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(buffer)].map(n=>n.toString(16).padStart(2,'0')).join('');
}

function reject(error,kind){
  return {facts:{state:kind,invalid:kind==='invalid',predict:false,fullWords:false,word:null,words:null},
    state:{},trace:{[kind==='invalid'?'inputError':'descriptorError']:{code:kind,
      path:error.path??null,detail:error.message}}};
}
function transition(request,previous,sha256){
  const {context:c,action}=request;
  const old=previous?.sha256===sha256 ? previous : null;
  const saved=clone(old?.saved??{});
  let {entry,use}=request;
  let values=clone(request.values);
  let operation='snapshot';
  if(own(c,'loadFrom')){
    if(!own(saved,c.loadFrom))throw Error('Saved draft missing or belongs to another source');
    ({entry,use,values}=clone(saved[c.loadFrom]));
    operation='restore';
  }else if(own(c,'delta')){
    // A deliberate edit may switch usage within the same command (e.g. removing a mode).
    if(!old||old.entry!==entry)throw Error('Missing matching parent draft');
    values=clone(old.values);
    for(const id of c.delta.remove??[])delete values[id];
    Object.assign(values,c.delta.set??{});
    operation='delta';
  }else if(action==='edit-text'){
    values=clone(old?.entry===entry&&old.use===use?old.values:{});
    operation='manual';
  }else if(own(c,'rawValues')){
    values=parseJSON(c.rawValues);
    operation='raw';
  }
  if(!object(values))throw new TypeError('Input values must be a JSON object');
  return {state:{entry,use,values,saved,sha256},operation};
}
function formSession(request,previous,sha256,m){
  const {context:c,action}=request;
  let change;
  try{change=transition(request,previous,sha256)}catch(e){return reject(e,'invalid')}
  const {state,operation}=change;
  const p=m.lookup(state.entry);
  const form=p?.['taffish:form'];
  const s=form?.scenarios.find(x=>x.key===state.use);
  if(!s)return reject(Error('Choose an entry and usage explicitly'),'needs_input');
  if(action==='adopt'){
    const ex=s.examples?.[0];if(!ex)throw Error('No example to adopt');
    const d=draft();adopt(d,p,ex);
    const parsed=inspect(d,p,s);
    if(Object.keys(parsed.errors).length)throw Error('Cannot decode example');
    state.values=parsed.values;
  }
  const {entry,use,values}=state;
  if(c.saveAs)state.saved[c.saveAs]=clone({entry,use,values});
  const manual=action==='edit-text';
  if(manual)state.manual=c.text;
  const context={manual};
  // Only availability, local edit and virtual resource facts may be supplied.
  for(const k of ['pendingIndex','available','complete','stdin','readObject','writeObject','occupied',
    'capture','collect','overwriteApproved','slot','transferRequested','pending','resourceIds'])
    if(own(c,k))context[k]=c[k];
  const report=assess(p,s,values,context);
  // A web snapshot has no trusted connection to the installation registry.
  const verifiedLaunch=false;
  const slots=report.bound?.resourceMappings??[];
  const facts={...form.entry,installedMatch:verifiedLaunch,verifiedCopy:report.copyVerified,
    helpAvailable:true,inputs:p.inputs.length,editable:s.inputs.map(r=>[r.input,...(r.segments??[])].join('/')),
    requires:report.interaction??null,missingInteraction:report.unmet??[],stale:manual,
    ...Object.fromEntries(['words','scope','state','missing','inputValid','order','invalid','pending',
      'complete','verifyOption','ignored','warningUnknown','inputCollision','runBlocked','planReady',
      'capturePlan','results','parentComplete'].filter(k=>own(report,k)).map(k=>[k,report[k]])),
    risks:report.riskKeys??[],predict:report.predict!=='withheld',copy:report.copyVerified,
    fullCall:report.words!==null && !c.transferRequested,fullWords:report.words!==null,
    collectionVerified:report.collect==='verified',collected:false,
    mapped:slots.filter(x=>x.mapped).length,missingCount:slots.filter(x=>!x.mapped).length,
    collision:!!report.captureCollision,streamMissing:report.streamState==='missing',
    unmet:report.rules.filter(r=>r.layer==='use'&&r.severity==='error'&&r.status==='fail').map(r=>r.key)};
  if(report.capture)facts.capture=report.capture.stdout??report.capture.stderr??null;
  if(report.bound)facts.binding=report.bound.binding;
  const failure=report.rules.find(r=>r.severity==='error'&&r.status==='fail');
  const message=report.rules.find(r=>r.severity==='warning'&&r.status==='fail');
  if(failure)Object.assign(facts,{layer:failure.layer,rule:failure.key,
    field:failure.check.causes.flatMap(x=>x.refs)[0]??null});
  if(message)facts.warning=message.key;
  const conditional=report.rules.find(r=>r.condition?.truth===null);
  if(conditional)facts.condition=conditional.status;
  if(c.inspect&&own(report.inputs,c.inspect)){
    const cell=report.inputs[c.inspect];
    facts.lexeme=numberText(cell.value);
    facts.word=cell.words?.at(-1)??null;
  }
  const paths=Object.values(report.paths);
  if(paths.length)facts.visibleOutput=paths[0];
  const trace={operation,selectedEntry:entry,action,origin:form.entry.origin,dispatch:form.entry.dispatch,
    requires:s.interaction?.requires??null,declaredVersion:m.app.version,streamOwner:p.stdin??null,
    fields:p.inputs.map(i=>i.id),mode:report.scope,resourceMappings:slots,report,
    automaticConclusions:manual?[]:report.results,history:manual&&previous?.sha256===sha256&&
      previous.entry===entry&&previous.use===use?previous.risks??[]:[],
    opened:c.panel??null,collections:[],forwarded:[]};
  state.risks=manual?trace.history:report.risks;
  return {facts,trace,state};
}
export async function review({request,catalog,previous=null,cursor=null}){
  const item=catalog[request.document];
  if(!item||typeof item.text!=='string')throw Error('Select an available description');
  const sha256=await digest(item.text);
  if(sha256!==item.sha256)throw Error('Source digest mismatch');
  const doc=parseJSON(item.text);
  const step={...request,context:request.context??{},values:own(request,'values')?request.values:{}};
  if(!object(step.context))throw Error('Invalid snapshot context');
  let result;
  if(queries.has(step.action)){
    result=await read({doc,text:item.text,sha256,catalog,request:step,previous,cursor});
  }else if(forms.has(step.action)){
    let m;
    try{m=model(doc)}catch(e){
      if(!e.code||e.code!=='descriptor_error')throw e;
      result=reject(e,e.code);
    }
    if(m)result=formSession(step,previous,sha256,m);
  }else throw Error('Unsupported operation');
  return {sha256,action:step.action,source:doc['taffish:app'],revision:doc['taffish:revision'],
    permission:'preview',...result};
}
