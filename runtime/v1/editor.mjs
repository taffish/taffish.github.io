import {parseJSON,stringify} from './binding.mjs';
import {assess} from './engine.mjs';
import {typed,esc,code,refText,formOf,interaction,param,label,displayType,inputType,allowsNull,valueHint} from './shared.mjs';
const own=(o,k)=>Object.hasOwn(o,k);
const arr=t=>typed(t).type==='array' && !['record','array'].includes(typed(typed(t).items).type);
const pathType=t=>['File','Directory'].includes(typed(t).type);
const jsonType=t=>['record','array'].includes(typed(t).type);
function fromExample(t,v){
  if(v==null)return v;
  const a=typed(t);
  if(pathType(t))return {class:a.type};
  if(a.type==='array')return v.map(x=>fromExample(a.items,x));
  if(a.type==='record')return Object.fromEntries(a.fields.filter(f=>own(v,f.name)).map(f=>[f.name,fromExample(f.type,v[f.name])]));
  return v;
}
function field(t,v,example=false){
  if(v===null)return {mode:'null'};
  const item=(t,v)=>({raw:pathType(t)?v.path??'':typeof v==='string'?v:stringify(example?fromExample(t,v):v),
    hint:pathType(t)?v.resourceHint:null,explicit:true});
  return arr(t)?{items:v.map(x=>item(typed(t).items,x))}:item(t,v);
}
function decode(t,item){
  if(item.mode==='null')return null;
  if(pathType(t))return {class:typed(t).type,...(item.raw?{path:item.raw}:{})};
  if(['string','enum'].includes(typed(t).type))return item.raw;
  return parseJSON(item.raw);
}
const blank=()=>({raw:'',explicit:false});
export function draft(){
  return {fields:Object.create(null),stdin:false,advanced:false,manual:null,available:[]};
}
export function adopt(d,p,ex,merge=false){
  if(!merge)d.fields=Object.create(null);
  for(const {ref,value} of ex.values){
    const i=p.inputs.find(x=>x.id===ref.input);
    d.fields[i.id]=field(i.type,value,true);
  }
  if(!merge)d.stdin=false; // sourceHint never connects the user's stdin
}
export function inspect(d,p,s){
  const pending=Object.create(null),values=Object.create(null),errors=Object.create(null);
  for(const i of p.inputs) {
    const id=i.id,f=d.fields[id];
    if(!f)continue;
    try{
      if(f.items){
        const list=[];
        f.items.forEach((item,j)=>{
          if(!item.explicit){pending[id]??=j;return;}
          list.push(decode(typed(i.type).items,item));
        });
        if(!(id in pending)||list.length)values[id]=list;
      }else if(f.mode!=='null'&&!f.explicit)pending[id]=true;
      else values[id]=decode(i.type,f);
    }catch(e){pending[id]=true;errors[id]=e.message;}
  }
  const report=assess(p,s,values,{pending,stdin:d.stdin,interaction:d.available});
  return {values,pending,errors,report};
}
const exampleText=e=>e.values.map(v=>code(v.ref.input+' = '+stringify(v.value))).join(' ');
export function panel(p,s,t) {
 const f=formOf(p);
 return `<div class="work-head"><a href="#entry-${p.id.slice(1)}">← ${t('用法与参数','Reference')}</a>
 <select id="change" aria-label="${t('切换用法','Change task')}">${f.scenarios.map(x=>`<option value="${x.key}" ${x.key===s.key?'selected':''}>${esc(x.label)}</option>`).join('')}</select></div>
 <div class="words">${code(p.baseCommand.join(' '))} · ${esc(s.kind)} · ${esc(s.inputScope)}</div>
 <h2>${esc(s.label)}</h2><p>${esc(s.doc)}</p>
 <div class="work-grid"><div>
 <section class="block">
 <div class="split"><h3>${t('试填参数','Try inputs')}</h3><button data-op="reset">${t('重置本用法','Reset task')}</button></div>
 ${(s.examples||[]).map((e,n)=>`<div class="eg"><b>${t('示例','Example')} · ${esc(e.key)} / ${esc(e.completeness)}</b><p>${esc(e.doc)}</p>
 <div>${exampleText(e)} ${esc(e.context.stdin.sourceHint)}</div><div class="actions"><button class="primary" data-op="adopt" data-n="${n}">${t('采用示例并替换','Replace with example')}</button><button data-op="merge" data-n="${n}">${t('合并到当前输入','Merge into inputs')}</button></div></div>`).join('')}
 <div id="controls"></div>
 <div id="stream"><b>stdin · ${esc(s.context.stdin)}</b> ${esc(s.context.doc)}
 ${s.context.stdin!=='unused'&&!p.stdin?`<label class="tick"><input id="stdin" type="checkbox">${t('假设已接入外部输入流（仅模拟）','Assume an external stream (simulation only)')}</label>`:''}
 <div>${t('交互','Interaction')}: ${esc(interaction(s,t))} ${esc(s.interaction?.doc)}</div>
 ${f.scenarios.some(u=>u.interaction?.requires.length)?`<fieldset><legend>${t('假设具备以下条件（仅模拟）','Assumed capabilities (simulation only)')}</legend>
 ${[...new Set(f.scenarios.flatMap(u=>u.interaction?.requires??[]))].map(k=>`<label class="tick"><input type="checkbox" data-cap="${k}"> ${esc(k)}</label>`).join('')}</fieldset>`:''}</div>
 </section></div>
 <aside class="verdict block"><div id="status" aria-live="polite"></div>
 <div class="actions"><button id="copy" data-op="copy" disabled>${t('复制参数数组','Copy argument array')}</button><button data-op="manual">${t('手写笔记','Manual notes')}</button></div>
 <label id="notes" hidden>${t('独立笔记 · 不进入上方数组或自动判断','Notes only · excluded from the argument array and assessment')}<textarea id="manual-text"></textarea></label>
 <div id="impacts"></div></aside></div>`;
}

function control(t,type,id,item,placeholder,fixed,row='',role){
  const a=typed(type), v=item?.raw??'', title=esc(id+(row===''?'':' '+(row+1)));
  const opts=`aria-label="${title}" data-value="${id}" data-row="${row}"`;
  if(a.type==='boolean'||a.type==='enum'){
    const choices=a.symbols??['true','false'];
    return `<select ${opts}><option value="">${t('待选择','Select…')}</option>${choices.map(x=>`<option value="${esc(x)}" ${v===x?'selected':''} ${fixed!==undefined&&String(fixed)!==x?'disabled':''}>${esc(a.symbols?x:x==='true'?t('是','Yes'):t('否','No'))}</option>`).join('')}</select>`;
  }
  if(jsonType(type))return `<textarea ${opts} spellcheck="false" rows="4" placeholder="${esc(placeholder||'JSON')}">${esc(v)}</textarea>`;
  const ph=item?.hint||placeholder||(pathType(type)?t('输入模拟路径，不读取文件','Enter a simulated path'):displayType(type,t,role));
  return `<input type="text" autocomplete="off" spellcheck="false" ${opts} value="${esc(v)}" placeholder="${esc(ph)}">`;
}
// A presentation hint, never an extra validation rule. An alternative or a
// guarded assertion must not make each individual member look mandatory.
export function usageHints(p,s){
  const grouped=new Set(), guarded=new Set(), direct=new Set();
  function inputsOf(expr,ids=new Set()){
    for(const ref of expr.refs??(expr.ref?[expr.ref]:[]))ids.add(ref.input);
    if(expr.arg)inputsOf(expr.arg,ids);
    for(const child of expr.args??[])inputsOf(child,ids);
    return ids;
  }
  function visit(x,conditional,alternative=false,negative=false){
    if(!x)return;
    if(x.op==='not')return visit(x.arg,conditional,alternative,!negative);
    if(x.args){
      const branch=alternative||(x.op===(negative?'all':'any')&&inputsOf(x).size>1);
      for(const child of x.args)visit(child,conditional,branch,negative);
      return;
    }
    const refs=x.refs??(x.ref?[x.ref]:[]);
    for(const ref of refs){
      if(alternative||refs.length>1)grouped.add(ref.input);
      else if(conditional)guarded.add(ref.input);
      else direct.add(ref.input);
    }
  }
  for(const rule of [...(formOf(p).rules??[]),...(s.rules??[])]){
    if(rule.severity!=='error')continue;
    // A guarded constraint on just one input (e.g. lower AND upper bounds)
    // is not a dependency between parameters. Its validation remains active.
    if(rule.when&&inputsOf(rule.assert,inputsOf(rule.when)).size===1)continue;
    visit(rule.assert,!!rule.when);
  }
  return {grouped,guarded,direct};
}
export function inputBadge(i,s,t,required,canEdit,{grouped,guarded,direct}){
  const id=i.id;
  if(required){
    const conditional=guarded.has(id)&&!direct.has(id)&&(allowsNull(i.type)||own(i,'default'));
    const badge=conditional?t('条件必填','Required now'):t('用法必填','Required');
    return canEdit?badge:badge+t(' · 用法外',' · Additional');
  }
  if(!canEdit)return t('用法外','Additional');
  if(guarded.has(id)||grouped.has(id))return t('按条件填写','Check conditions');
  return s.common.some(r=>r.input===id)?t('常用可选','Common · Optional'):t('可选','Optional');
}
function fieldBox(p,s,t,d,i,required,fixed,canEdit,report,hints){
  const id=i.id, f=d.fields[id], a=typed(i.type), isArray=arr(i.type), isNull=f?.mode==='null';
  const sample=s.examples?.[0]?.values.find(v=>v.ref.input===id)?.value;
  const suggestion=s.suggestions?.find(v=>v.ref.input===id);
  const placeholder=(v)=>v==null?'':typeof v==='string'?v:v.resourceHint&&typeof v.resourceHint==='string'?v.resourceHint:stringify(v);
  const hint=report.inputs[id], group=formOf(p).groups?.find(g=>g.inputs.some(r=>r.input===id));
  const op=(k,str,attrs='')=>`<button type="button" data-op="${k}" ${attrs}>${str}</button>`;
  const marker=inputBadge(i,s,t,required,canEdit,hints);
  return `<section class="field" data-field="${id}"><div class="split"><h4>${code(label(i))}　${esc(i.label)}</h4>
  <small class="${required?'req':''}">${marker}</small></div>
  <small><span class="hf-type">${esc(inputType(i,t))}</span> ${own(i,'default')?' · CWL default: '+esc(stringify(i.default)):''}
  ${fixed!==undefined?' · '+t('要求值','Required value')+' '+esc(stringify(fixed)):''}${group?.label?' · '+esc(group.label):''}</small>
  <p>${esc(valueHint(i))}</p>
  ${isNull?code('null'):isArray?`<div class="list">${(f?.items??(required?[blank()]:[])).map((item,j)=>`<div class="row" data-item="${j}">
    ${control(t,a.items,id,item,placeholder(sample?.[j]),undefined,j,i['taffish:inputRole'])}
    ${typed(a.items).type==='string'?op('literal-empty','""',`aria-label="${t('确认此项为空串','Confirm empty string')}" ${item.raw?'hidden':''}`):''}
    ${op('up','↑',`aria-label="${t('上移','Move up')}" ${j?'':'disabled'}`)}
    ${op('remove','×',`aria-label="${t('移除此项','Remove item')}" ${!f?'disabled':''}`)}
  </div>`).join('')}${op('append',t('＋ 添加一项','+ Add item'))} ${f?.items?.length===0?code('[]'):''}</div>`:
    control(t,i.type,id,f,placeholder(sample),fixed,'',i['taffish:inputRole'])}
  <div class="split"><small class="input-state"></small>${f?op('omit',t('撤销赋值','Omit')):''}</div>
  ${suggestion?`<p>${esc(suggestion.doc)} ${op('suggest',t('采用建议','Apply')+' '+esc(stringify(suggestion.value)))}</p>`:''}
  <details><summary>${t('说明与高级赋值','Details & explicit values')}</summary>
  ${param(i,t)}<div class="actions">
  ${allowsNull(i.type)||own(i,'default')?op('null',t('显式 null','Explicit null')):''}
  ${a.type==='string'?op('empty',t('确认空串','Empty string')):''}
  ${isArray?op('empty',t('确认空列表','Empty list')):''}
  </div></details></section>`;
}
export function fields(p,s,t,d,r){
  const hints=usageHints(p,s);
  const required=r.required.map(x=>x.input), common=s.common.map(x=>x.input), applicable=new Set(s.inputs.map(x=>x.input));
  const all=[...new Set([...required,...common,...(formOf(p).groups||[]).flatMap(g=>g.inputs.map(x=>x.input)),...p.inputs.map(i=>i.id)])];
  const more=all.filter(id=>!applicable.has(id));
  const render=id=>fieldBox(p,s,t,d,p.inputs.find(i=>i.id===id),required.includes(id),
    r.fixed.find(x=>x.ref.input===id&&!x.ref.segments?.length)?.value,applicable.has(id),r,hints);
  return all.filter(id=>applicable.has(id)).map(render).join('')+
    (more.length?`<details id="extra" ${d.advanced||more.some(id=>own(d.fields,id))?'open':''}><summary>${t('高级自定义','Customize')} · ${more.length}</summary>
    <p>${s.inputScope==='closed'?t('改变调用后按自定义草稿处理。','Changes to the call create a custom draft.'):t('以下参数是否适用尚未核实。','Applicability is unconfirmed.')}</p>${more.map(render).join('')}</details>`:'');
}

export function change(d,p,s,id,op,n){
  const i=p.inputs.find(x=>x.id===id), f=d.fields[id];
  if(op==='reset')Object.assign(d,draft());
  if(op==='adopt'||op==='merge')adopt(d,p,s.examples[n],op==='merge');
  if(op==='omit')delete d.fields[id];
  if(op==='null')d.fields[id]=field(i.type,null);
  if(op==='empty')d.fields[id]=field(i.type,arr(i.type)?[]:'');
  if(op==='suggest')d.fields[id]=field(i.type,s.suggestions.find(x=>x.ref.input===id).value);
  if(op==='append'){
    if(!f?.items){
      const required=inspect(d,p,s).report.required.some(x=>x.input===id);
      d.fields[id]={items:!f&&required?[blank()]:[]};
    }
    d.fields[id].items.push(blank());
  }
  if(op==='literal-empty'){
    d.fields[id]??={items:[]};
    d.fields[id].items[n]={raw:'',explicit:true};
  }
  if(op==='up'&&n>0)[f.items[n-1],f.items[n]]=[f.items[n],f.items[n-1]];
  if(op==='remove')f.items.splice(n,1);
}
export function edit(d,id,raw,row){
  const item={raw,explicit:raw!==''};
  if(row==='')d.fields[id]=item;
  else {
    d.fields[id]??={items:[]};
    d.fields[id].items[Number(row)]=item;
  }
}
export function draw(root,p,s,t,d,rebuild=false){
 const {report:r,pending,errors,values}=inspect(d,p,s), f=formOf(p);
 const q=sel=>root.querySelector(sel), controls=q('#controls');
 const layout=stringify([r.required,r.fixed,Object.keys(d.fields)]);
 if(rebuild||controls.dataset.layout!==layout){
   const prev=document.activeElement, key=prev?.dataset.value, row=prev?.dataset.row;
   const start=prev?.selectionStart,end=prev?.selectionEnd;
   controls.innerHTML=fields(p,s,t,d,r);controls.dataset.layout=layout;
   if(key){
     const el=q(`[data-value="${key}"][data-row="${row}"]`);
     el?.focus({preventScroll:true});if(start!=null)el?.setSelectionRange(start,end);
   }
 }
 if(q('#stdin'))q('#stdin').checked=d.stdin;
 for(const el of root.querySelectorAll('[data-cap]'))el.checked=d.available.includes(el.dataset.cap);
 const states={invalid:t('检查输入','Check inputs'),needs_input:t('还需填写','Input needed'),preview:t('逻辑参数已生成','Arguments available'),
  needs_resource:t('核对资源','Check resources'),unsupported:t('暂不支持此绑定','Unsupported binding'),unknown:t('尚未确定','Undetermined'),descriptor_error:t('描述有冲突','Descriptor conflict')};
 const scope={guided:t('按用法','Guided'),custom:t('自定义草稿','Custom draft'),unconfirmed:t('适用性未确定','Scope unconfirmed')};
 for(const box of controls.querySelectorAll('.field')){
   const id=box.dataset.field, hint=r.inputs[id];
   for(const button of box.querySelectorAll('[data-op=literal-empty]')){
     const item=d.fields[id]?.items[Number(button.closest('[data-item]').dataset.item)];
     button.hidden=!!item?.raw;
   }
   const issue=r.diagnostics.some(x=>/^(invalid|needs_input|needs_resource)\//.test(x)&&x.split('/').slice(2).includes(id));
   box.classList.toggle('bad',issue||own(pending,id));
   box.querySelector('.input-state').textContent=errors[id]||(
    own(pending,id)?t('待填，请补全或撤销','Pending · complete or omit'):
    issue?t('请核对值或条件','Check value or conditions'):
    (own(values,id)?t('已提供','Provided'):t('未提供','Omitted'))+
    (r.origins[id]?.[1]?t(' · 采用 CWL 默认值',' · CWL default'):'')+
    (hint?.emitted===true?t(' · 参与命令',' · emitted'):hint?.emitted===false?t(' · 不发参数',' · not emitted'):''));
 }
 const messages=new Set(), reasons=new Set();
 const labels={
   needs_resource:t('资源或环境待核','Resource or environment needed'),
   unsupported:t('绑定受限','Binding restricted'),
   warning:t('提醒','Warning'),pending_warning:t('提醒条件未决','Warning unresolved')
 };
 for(const key of r.diagnostics){
   const [level,layer,k,...tail]=key.split('/');
   if(level!==r.state)reasons.add(labels[level]||states[level]||level);
   const rule=r.rules.find(x=>x.key===k&&x.layer===layer);
   const gap=level==='unsupported'&&layer==='entry'&&p['taffish:coverage'].gaps?.find(g=>g.key===k);
   const input=layer==='input'&&p.inputs.find(i=>i.id===k);
   const number=input&&['float','double'].includes(typed(input.type).type);
   const detail=rule?rule.doc:layer==='collision'?t('路径重合，可能写入、截断或删除已有内容。请分开读写路径；如需原地处理，请先备份或使用副本。','Overlapping paths may modify, truncate or delete data. Separate inputs and outputs, or back up and use a copy for in-place work.'):
    gap?gap.doc:
    level==='unsupported'&&number?t('已保留数字原文，当前精度或写法无法确认等价传参。','Number preserved; precision or spelling prevents a verified binding.'):
    level==='unsupported'&&input?t('当前绑定不能确认等价传参。保留原值，查阅参数与缺口。','Cannot verify this binding. Values retained; check the parameter and gaps.'):
    layer==='stream'&&level==='needs_resource'?t('需要外部标准输入；示例不能代替接入。','An external stream is needed. Examples do not supply stdin.'):
    layer==='stream'?t('标准输入来源未确认或与所选用法冲突，请核对接入方式。','Check the stdin source against this task.'):
    k==='interaction'?t('当前页面不提供此交互环境。','This interaction is not available here.'):
    layer==='snapshot'?t('请完成编辑或撤销。','Complete or cancel the edit.'):
    level==='needs_resource'?t('请为示意资源填写模拟路径。','Supply a simulated path for the example resource.'):
    states[level]||level;
   messages.add(`<li>${input?code(label(input))+' ':''}${esc(detail)} <small>${esc(key)}</small></li>`);
 }
 const ok=r.words!==null;
 q('#status').innerHTML=`<div class="split"><h3>${states[r.state]}</h3>${code(scope[r.scope])}</div>
 ${reasons.size?`<p class="limits">${t('同时存在','Also')}: ${esc([...reasons].join(' · '))}</p>`:''}
 ${r.interaction===null?`<p>${t('交互要求尚未确认，不能推定无需交互。','Interaction requirements unconfirmed; do not assume none.')}</p>`:''}
 ${r.outside.length?`<p>${t('用法外赋值','Outside scope')}: ${r.outside.map(x=>code(refText(x))).join(' ')}</p>`:''}
 ${r.scope!=='guided'?`<p>${t('当前组合不能沿用原用法的结果。','This combination cannot inherit the selected results.')}</p>`:''}
 ${ok?`<div class="argv">${r.words.map(w=>`<span>${esc(!w||/\s/.test(w)?JSON.stringify(w):w)}</span>`).join(' ')}</div>`:''}
 <small>${t('逻辑词不是 shell 命令。未核实启动器、路径或实际传参。','Logical words, not a shell command. Launcher, paths and transport unverified.')}</small>
 <ul class="diagnostics">${[...messages].join('')}</ul>`;
 q('#copy').disabled=!ok||!!r.collisions.length;
 q('#notes').hidden=d.manual===null;
 if(d.manual!==null&&q('#manual-text').value!==d.manual)q('#manual-text').value=d.manual;
 q('#impacts').innerHTML=`${r.risks.map(([key,kind,target,status])=>`<div class="warn" data-risk="${key}"><b>${esc(kind)} · ${esc(status)}</b> ${code(target??'?')}<p>${esc(f.effects.find(e=>e.key===key).doc)}</p></div>`).join('')}
 ${r.gaps.map(([key,status])=>{
   const gap=p['taffish:coverage'].gaps.find(g=>g.key===key);
   return `<p data-gap="${key}">${code(gap.area+' · '+gap.impact+' · '+status)} ${esc(gap.doc)}</p>`;
 }).join('')}
 ${Object.entries(r.capture).map(([stream,target])=>`<p>${code(stream+' → '+target)} ${t('为 CWL 捕获声明，页面不执行捕获。','Declared CWL capture only; this page captures nothing.')}</p>`).join('')}
 <h4>${t('条件性结果','Conditional results')}</h4>
 ${r.results.map(key=>{const card=f.results.find(c=>c.key===key);return `<div class="result" data-result="${key}">${code(card.kind)} <b>${esc(card.label)}</b> ${own(r.paths,key)?code(r.paths[key]):''}<p>${esc(card.doc)}</p></div>`;}).join('')||t('当前不预测成功结果。','Success predictions withheld.')}
 ${r.undecided.map(key=>`<p>${t('结果条件待核','Result condition unresolved')}: ${esc(f.results.find(c=>c.key===key).label)}</p>`).join('')}
 <p>${t('只作模拟，不读取或写入文件，不收集结果。','Simulation only. No file access or collection.')}</p>
 <details><summary>${t('查看完整判断','Inspect decision')}</summary><pre id="decision">${esc(stringify({entry:p.id,use:s.key,values,pending,available:d.available,editable:s.inputs.filter(x=>!x.segments?.length).map(x=>x.input),report:r}))}</pre></details>`;
 return r;
}
