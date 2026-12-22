// Preference only controls which inputs can be added. The frozen assessor
// decides scope and eligibility; mode buttons never alter a decision.
import {label,typed,inputType} from './shared.mjs';
import {follow} from './shell.mjs';
function el(tag,cls,text){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text)n.textContent=text;
  return n;
}
function button(title){
  const b=el('button','',title);b.type='button';return b;
}
export function extraIds(p,s,d){
  const within=new Set(s.inputs.map(ref=>ref.input));
  return p.inputs.filter(i=>!within.has(i.id)&&Object.hasOwn(d.fields,i.id)).map(i=>i.id);
}
export function modeBar(t){
  const box=el('div','he-mode'),options=el('div','he-options');
  options.setAttribute('role','group');
  options.setAttribute('aria-label',t('参数模式','Parameter mode'));
  for(const [id,title] of [['standard',t('标准模式','Standard')],['expert',t('专家模式','Expert')]]){
    const b=button(title);
    b.dataset.modeChoice=id;
    b.setAttribute('aria-describedby','he-hint');
    options.append(b);
  }
  const hint=el('p','he-hint');hint.id='he-hint';
  const prompt=el('div','he-confirm');prompt.hidden=true;
  const submit=button(t('移除并切换','Remove and switch')),cancel=button(t('保留输入','Keep inputs'));
  submit.dataset.switch='clear';cancel.dataset.switch='cancel';
  prompt.append(el('p'),submit,cancel);
  box.append(options,hint,prompt);
  return box;
}
function showRequest(host,p,s,d,t){
  const prompt=host.querySelector('.he-confirm');
  const extra=extraIds(p,s,d);
  prompt.hidden=!(d.switchPending&&extra.length);
  if(prompt.hidden)return;
  const names=extra.map(id=>label(p.inputs.find(i=>i.id===id))).join(', ');
  prompt.querySelector('p').textContent=t('切回标准模式将移除以下参数及其引用设置，保留手工稿：','Switching back removes these inputs and quote choices. Manual drafts are retained: ')+names;
}
export function requestMode(host,p,s,d,b,r,t){
  const next=b.dataset.modeChoice==='expert'||!!b.dataset.expertPicker;
  const extra=extraIds(p,s,d);
  if(b.dataset.switch==='cancel'||next===!!d.expert){
    d.switchPending=false;
    showRequest(host,p,s,d,t);
    if(b.dataset.switch==='cancel')host.querySelector('[data-mode-choice=expert]').focus({preventScroll:true});
    return false;
  }
  if(!next&&extra.length&&b.dataset.switch!=='clear'){
    d.switchPending=true;showRequest(host,p,s,d,t);
    host.querySelector('[data-switch=cancel]').focus({preventScroll:true});
    return false;
  }
  if(!next)for(const id of extra){
    follow(d,p,s,id,'omit');delete d.fields[id];
  }
  d.switchPending=false;d.expert=next;
  return true;
}
export function syncMode(host,p,s,d,r,t){
  const mode=d.expert?'expert':'standard';
  host.dataset.preference=mode;
  for(const b of host.querySelectorAll('[data-mode-choice]'))
    b.setAttribute('aria-pressed',String(b.dataset.modeChoice===mode));
  const count=new Set(s.inputs.map(ref=>ref.input)).size;
  host.querySelector('.he-hint').textContent=d.expert?
    (count<p.inputs.length?t('可添加同一命令的其他参数。超出用法后不预测结果，硬性检查仍生效。','Add other inputs for this command. Outside this task, predictions stop and checks still apply.'):
    t('该用法已列出此命令的全部参数。专家模式不会放宽检查。','This task already lists every input. Expert mode keeps all checks.')):
    t('只列出当前用法的参数。灰色示例值不算已填。','Only this task’s inputs. Placeholders are not values.');
  const hint=host.querySelector('.he-hint');
  if(s.inputScope==='open')hint.append(t(' 该用法只列出部分适用参数。',' This task’s input list is not exhaustive.'));
  const outside=d.terminal!=null||r.scope!=='guided';
  let note=host.querySelector('.he-reference-only');
  if(!note){
    note=el('p','he-reference-only');
    host.querySelector('#stream').before(note);
  }
  note.hidden=!outside;
  if(outside)note.textContent=t('以下输入环境和步骤说明仅供原用法参考，当前草稿需要重新核实。','Input conditions and step references describe the original task only. Recheck them for this draft.');
  const guide=host.querySelector('.he-steps summary');
  if(guide){
    guide.dataset.heading??=guide.textContent;
    guide.textContent=guide.dataset.heading+(outside?t(' · 仅原用法',' · Original task only'):'');
  }
  showRequest(host,p,s,d,t);
  for(const box of host.querySelectorAll('.hf-field:not([hidden])')){
    if(!s.inputs.some(ref=>ref.input===box.dataset.field)){
      box.dataset.outside='true';
      box.querySelector('.hf-role').textContent=s.inputScope==='closed'?t('用法外','Outside task'):t('适用性待核实','Unconfirmed');
    }
  }
}

// Read collision operands from the report rather than parsing a path out of
// the diagnostic string. A target may be the very same Ref as the input.
function overlap(r,diag,t) {
  const pair=r.collisions.find(keys=>keys.join('/')===diag.slice(2).join('/'));
  if(!pair)return;
  function operand(key){
    const [kind,id,...segments]=key.split('/');
    if(kind==='stream')return {name:t('捕获 ','capture ')+id,stream:true};
    if(kind==='occupied')return {name:t('已有文件','existing file')};
    const ref=kind==='input'?{input:id,segments}:kind==='effect'?
      r.effects.find(x=>x.key===id)?.target:r.cards.find(x=>x.key===id)?.pathFrom;
    return {name:ref?[ref.input,...ref.segments??[]].join('/'):key,id:ref?.input};
  }
  const [a,b]=pair.map(operand);
  const same=a.id&&a.name===b.name,read=pair[0].startsWith('input/');
  const action=same?
    t('同一参数既是输入，也标记了可能写入的位置。重填路径不能分开两者。请保护原件，核对下方风险及原地操作条件。',
      'One input also identifies a potential write target. Changing its path cannot separate the two. Protect the original and check the risks and in-place requirements below.'):
    a.stream||b.stream?
      t('捕获输出可能截断已有文件。请将捕获目标与输入及其他输出分开。','Capturing output may truncate a file. Keep the capture separate from inputs and other outputs.'):
    read?t('写入可能影响输入。请分开读写路径，并确认实际文件不同。','Writing may affect the input. Use separate paths and verify they refer to different files.'):
      t('两个写入位置重合。请分别指定不同目标。','Two writes target the same location. Use separate destinations.');
  return {action,name:same?a.name:a.name+' ↔ '+b.name,id:a.id??b.id};
}

// Put corrective actions first, but keep the exact diagnostics and the
// author's rule/gap wording available (never infer a rule from prose).
export function explain(li,diag,p,s,d,r,t){
  const [level,layer,key,...tail]=diag;
  const conflict=layer==='collision'&&overlap(r,diag,t);
  const gap=level==='unsupported'&&layer==='entry'&&p['taffish:coverage'].gaps.find(g=>g.key===key);
  const id=conflict?conflict.id:layer==='input'?key:tail[0];
  const i=p.inputs.find(x=>x.id===id);
  const detail=li.querySelector('small');
  let action;
  if(conflict){
    action=conflict.action;
    li.prepend(el('code','',conflict.name));
  }else if(layer==='snapshot'&&key==='pending'&&i){
    const type=typed(i.type),item=type.type==='array'?typed(type.items):type;
    const v=d.fields[id], pending=v?.items?.findIndex(x=>!x.explicit);
    const row=pending>=0?t('第 '+(pending+1)+' 项：','Item '+(pending+1)+': '):'';
    const needed=r.required.some(x=>x.input===id);
    action=row+(['File','Directory'].includes(item.type)?
      t('填写运行环境中的路径，灰字只是提示。','Enter the path on the target machine. Placeholder text is not a value.'):
      ['boolean','enum'].includes(item.type)?t('请选择一项。','Select a value.'):
      t('请填写有效值，类型为 ','Enter a value of type ')+inputType(i,t)+'.');
    if(!needed)action+=t(' 不使用时请移除该参数。',' Remove this option if not needed.');
  }else if(layer==='input'&&level==='needs_resource'){
    const stream=p.stdin==='$(inputs.'+id+'.path)';
    action=stream?t('此文件提供标准输入。先填路径，路径不会追加到参数末尾。','This file supplies stdin. Map its path first. It is not a positional argument.'):
      t('请填运行环境中的文件或目录路径。示例没有关联实际资源。','Enter a file or directory path on the target machine. The example does not supply the resource.');
  }else if(layer==='input'&&level==='needs_input'){
    action=t('必填项，请填写后再试。','This input is required. Supply a value.');
  }else if(layer==='input'&&level==='invalid'&&i){
    action=t('当前值不符合类型或绑定要求，请核对：','Check the value against its type and binding: ')+inputType(i,t);
  }else if(layer==='input'&&level==='unsupported'&&i&&['float','double'].includes(typed(i.type).type)){
    action=t('已保留数值原文。当前写法、精度或数量级超出自动传参范围。请核对参数说明，不要为生成命令而改变数值。',
      'Original number preserved. Its spelling, precision or magnitude is outside automatic binding. Check the option reference; do not change the value just to generate a command.');
  }else if(layer==='stream'&&level==='needs_resource'){
    action=t('需接入外部标准输入。仅在模拟已接入时勾选左侧输入流选项。','External stdin is required. Select the stream option only to simulate a connected input.');
  }else if(layer==='stream'&&level==='invalid'&&p.stdin){
    action=t('文件已占用标准输入，不能同时使用外部管道。','File stdin conflicts with an external stream. Use a single source.');
  }else if(key==='interaction'&&layer==='use'){
    action=t('请核实运行环境条件。勾选仅表示模拟具备：','Check this requirement on the target machine. The checkbox only simulates: ')+tail.join(', ');
  }
  if(action){
    const flag=li.querySelector('code');
    li.replaceChildren(...(flag?[flag]:[]),document.createTextNode(' '+action+' '),detail);
  }else if(level==='unsupported'&&layer==='entry'){
    const refs=gap?.refs?.map(ref=>ref.input);
    const related=refs?.length?' ('+[...new Set(refs)].join(', ')+')':'';
    li.replaceChildren(t('绑定受限','Binding restricted')+related+t('：',': '),
      gap?.doc??t('当前无法可靠转交全部参数。请核对本版用法。','Cannot forward all arguments reliably. Check the reference for this version.'),detail);
  }else if(layer==='use'||layer==='entry'){
    li.prepend(level==='warning'||level==='pending_warning'?t('提醒：','Note: '):layer==='use'?t('用法要求：','Task rule: '):t('命令要求：','Command rule: '));
  }
  const trace=el('details','he-code');
  detail.replaceWith(trace);
  trace.append(el('summary','',t('诊断标识','Diagnostic ID')),detail);
  if(conflict)return conflict;
}

export function advise(host,plan,d,r,t){
  const q=sel=>host.querySelector(sel);
  const blocked=q('#copy-shell').disabled;
  q('.hf-terminal').dataset.blocked=String(blocked);
  const badge=q('.sh-badge'),warn=q('.sh-warning');
  if(d.terminal==null&&r.scope!=='guided'&&!blocked){
    badge.textContent=r.scope==='custom'?t('自定义草稿','Custom draft'):t('适用性待核实','Unconfirmed draft');
  }
  if(plan.notes.includes('check')){
    const has=prefix=>r.diagnostics.some(key=>key.startsWith(prefix));
    const conflict=r.collisions.length>0, binding=has('unsupported/');
    const needs=[
      conflict&&t('读写目标重合','Overlapping paths'),
      has('needs_resource/input/')&&t('缺少资源路径','Paths needed'),
      has('needs_resource/stream/')&&t('缺少标准输入','External stdin needed'),
      has('needs_resource/use/interaction/')&&t('待确认运行环境','Environment unconfirmed')
    ].filter(Boolean);
    if(r.state==='needs_resource'&&needs.length)q('#status h3').textContent=needs.join(' · ');
    const hint=conflict?t('写入可能影响原有内容，暂不可复制。','Writes may affect existing data. Copying is disabled.'):
      needs.length?t('请核对下方列出的运行条件。','Check the required resources below.'):
      r.pending?t('有参数尚未填完或格式不正确。','A value is incomplete or malformed.'):
      r.state==='unsupported'?'':
      t('请先核对下方标出的输入。','Check the inputs marked below.');
    warn.textContent=[hint,binding&&t('绑定受限，专家模式也不能生成完整命令。','Binding restricted. Expert mode cannot supply a full command.'),
      d.terminal!=null&&!plan.copy&&t('手工稿已保留，暂不可复制。','Your edit is retained; copying is disabled.')].filter(Boolean).join(' ');
  }
  if(d.terminal==null&&r.state==='preview'&&!plan.copy)
    q('#status h3').textContent=t('表单已填 · 草稿待确认','Form complete · Check draft');
  if(d.terminal!=null&&blocked)q('#status h3').textContent=t('暂不可复制 · 表单检查','Copy unavailable · Form assessment');
  q('.hf-mobile span').textContent=q('#status h3').textContent;
  for(const box of host.querySelectorAll('.hf-field:not([hidden])')){
    const id=box.dataset.field;
    const state=box.querySelector('.hf-field-state');
    const pending=d.fields[id];
    const keys=r.diagnostics.filter(k=>k.split('/').slice(2).includes(id));
    if(r.collisions.some(([a])=>a==='input/'+id||a.startsWith('input/'+id+'/')))
      state.textContent=t('此输入与写入目标重合 · 请核对风险','Input overlaps a write target · review risks');
    else if(keys.some(k=>k.startsWith('needs_resource/input/')))
      state.textContent=t('缺少路径 · 请填实际运行时使用的路径','Path needed · enter the path used at runtime');
    else if(keys.some(k=>k.startsWith('unknown/snapshot/pending/'))&&pending)
      state.textContent=t('待填 · 请核对值或类型：','Pending · check value or type: ')+box.querySelector(':scope>small').textContent.trim();
    if(keys.some(k=>k.startsWith('unsupported/input/'))){
      box.dataset.problem='true';
      state.textContent=t('当前值无法可靠绑定，已保留原值。','Binding unavailable. Your value is preserved.');
    }
    const ide='he-state-'+id;state.id=ide;
    for(const input of box.querySelectorAll('[data-value]')){
      input.setAttribute('aria-describedby',ide);
      input.setAttribute('aria-invalid',box.dataset.problem);
    }
  }
}
