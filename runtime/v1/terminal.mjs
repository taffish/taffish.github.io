import {modes,modeFor,scope,terminal,plainLine} from './shell.mjs';

function node(tag,cls,text) {
  const el=document.createElement(tag);el.className=cls;
  if(text!==undefined)el.textContent=text;
  return el;
}
export function controls(t,actions,notes){
  const area=node('div','sh-main'),head=node('div','sh-head');
  const label=node('label','',t('终端命令','Terminal command'));
  const text=node('textarea','');
  text.id=label.htmlFor='shell-command';text.spellcheck=false;text.rows=3;text.autocomplete='off';
  text.placeholder=t('补齐下方提示的条件后，查看本版本命令。','Complete the form to draft the versioned command.');
  head.append(label,node('small','sh-badge'));
  const bar=node('div','sh-actions');
  const copy=node('button','',t('复制命令','Copy command')),restore=node('button','',t('恢复表单生成','Restore from form'));
  copy.id='copy-shell';copy.disabled=true;restore.id='restore-shell';restore.hidden=true;
  bar.append(copy,restore);
  const warn=node('p','sh-warning');
  warn.setAttribute('role','status');
  area.append(head,text,bar,node('p','sh-note'),warn);
  const more=node('details','');more.id='shell-advanced';
  more.append(node('summary','',t('高级信息 · 参数数组与笔记','Advanced · Arguments and notes')),node('div','sh-argv'),actions,notes);
  return {area,more};
}

function group(d,t,id,index='',leaf=''){
  const nodeGroup=node('div','sh-quotes');
  const name=id+(index===''?'':'['+(Number(index)+1)+']')+(leaf?'.'+leaf:'');
  nodeGroup.setAttribute('role','radiogroup');
  nodeGroup.setAttribute('aria-label',t('引用方式 · ','Quoting · ')+name);
  nodeGroup.append(node('span','sh-label',leaf?name:t('引用','Quote')));
  const labels=t(['原样','外双','外单','内单','内双'],['Raw','Outer "','Outer \'','Inner \'','Inner "']);
  const hints=t(['不加引号（原样）','外层双引号','外层单引号','保留内层单引号','保留内层双引号'],
    ['Raw text','Outer double quotes','Outer single quotes','Preserve inner single quotes','Preserve inner double quotes']);
  const current=modeFor(d,id,index,leaf);
  for(const [k,mode] of modes.entries()){
    const label=node('label',''),radio=node('input','');
    radio.type='radio';radio.name='sh-'+name;radio.value=mode;
    radio.checked=mode===current;
    radio.dataset.quote=id;radio.dataset.index=index;radio.dataset.leaf=leaf;
    label.title=hints[k];radio.setAttribute('aria-label',label.title);
    label.append(radio,node('span','',labels[k]));nodeGroup.append(label);
  }
  const info=node('details','sh-info'),help=node('summary','','?');
  help.setAttribute('aria-label',t('了解引用方式','How quoting works'));
  info.append(help,node('p','',t(
    '原样：按输入拼写。外双 / 外单：保护本机终端中的一个参数，双引号仍允许变量展开，单引号保留字面值。外层引号通常会被终端去掉。\n内单 / 内双：把引号传给 TAFFISH，供后续 shell 使用。内单保留字面值，内双允许变量在后续环境中展开。具体传递取决于包装器。Hub 不展开变量。',
    'Raw uses your text. Outer quotes group one argument for the local shell; double quotes allow named variables, single quotes keep them literal. The shell usually strips these quotes.\nInner quotes pass through to TAFFISH for a later shell. Single preserves literal text; double allows later expansion. Delivery depends on the wrapper. Hub never expands variables.')));
  nodeGroup.append(info);return nodeGroup;
}
export function attach(host,p,d,t){
  for(const box of host.querySelectorAll('.hf-field:not([hidden])')){
    const id=box.dataset.field,i=p.inputs.find(x=>x.id===id);
    const kind=scope(i);
    if(kind==='none'||kind==='record')continue;
    if(kind==='joined'){
      box.querySelector('.list')?.after(group(d,t,id));continue;
    }
    for(const field of box.querySelectorAll('[data-value]')){
      const active=document.activeElement===field;
      const start=field.selectionStart,end=field.selectionEnd;
      const wrap=node('div','sh-value');
      field.replaceWith(wrap);
      wrap.append(field,group(d,t,id,field.dataset.row));
      if(active){
        field.focus({preventScroll:true});
        if(start!=null)field.setSelectionRange(start,end);
      }
    }
  }
}
const reason=t=>({
  check:t('请先处理下方提示。','Resolve the items below.'),
  mapping:t('无法核实启动器或逐词对应关系，仅保留表单判断。','Cannot confirm launcher or word mapping. Form assessment only.'),
  raw:t('原样输入可能被拆分或展开。请先选择引用方式；要保留字面值可选「内单」。','Raw input can split or expand. Choose a quote mode, e.g. inner single for literal text.'),
  unsafe:t('外层引用不会保留到后续解析，请改为内层引用。','Outer quotes are removed before later parsing. Choose inner quotes.'),
  control:t('含控制字符，不能复制为一行命令。','Control characters prevent one-line copying.'),
  variable:t('变量未在网页展开，实际值取决于终端和引用方式。','Variable expansion depends on your terminal and quoting.'),
  outer:t('外层引号只保护本机传参；如需保留到后续解析，请选内层引用。','Outer quotes protect the first shell only. Use inner quotes for the later shell.'),
  external:t('需自行接入标准输入。此处未生成管道或重定向。','Connect stdin separately. No pipe or redirection is included.'),
  internal:t('文件需映射到标准输入，当前不自动生成重定向。','Mapped file stdin requires redirection not provided by this editor.'),
  capture:t('未附加 CWL 的输出捕获或重定向。','Does not add CWL output capture or redirection.'),
  custom:t('已偏离原用法，请自行核对参数组合与输入来源。','Check this custom combination and its input sources independently.'),
  line:t('仅复制非空单行命令。','Only nonempty single-line commands can be copied.')
});

export function output(host,app,p,d,r,t){
  const q=s=>host.querySelector(s),plan=terminal(app,p,d,r),status=q('#status');
  const area=q('.sh-main'),text=q('#shell-command'),copy=q('#copy-shell');
  const edited=d.terminal!=null;
  const current=edited?d.terminal:plan.text;
  if(text.value!==current)text.value=current;
  const notes=reason(t);
  const ok=plan.copy&&plainLine(current);
  area.dataset.state=edited?'manual':ok?'auto':'blocked';
  q('.sh-badge').textContent=edited?t('手工草稿','Manual draft'):ok?t('表单草稿','Form draft'):t('待确认','Check inputs');
  q('#restore-shell').hidden=!edited;
  copy.disabled=!ok;
  copy.textContent=t('复制命令','Copy command');
  q('.sh-note').textContent=edited?t('手工修改未校验。下方仅为表单判断，不适用于手工命令；重新填表不会覆盖此稿。','Unchecked edit. The assessment below applies only to the form. Form edits will not overwrite this draft.'):
    t('POSIX 草稿，可直接编辑。未核实本机安装和实际传参，不执行命令。','Editable POSIX draft. Installation and delivery not verified. Nothing is run.');
  const warnings=plan.notes.map(key=>notes[key]);
  if(edited&&!plainLine(current))warnings.unshift(notes.line);
  if(plan.fields.length)warnings.push(plan.fields.join(' · '));
  q('.sh-warning').hidden=!warnings.length;
  q('.sh-warning').textContent=warnings.join('\n');
  const box=q('.sh-argv');
  const chips=status.querySelector('.argv'),subtitle=status.querySelector(':scope > small');
  box.replaceChildren();
  if(chips)box.append(chips);
  if(subtitle)box.append(subtitle);
  box.append(node('small','',t('此为表单的 CWL 绑定结果。命令草稿单独应用版本名与所选引用，不保证等价。','CWL binding of the form. Version and quote choices apply to the draft only; equivalence is not guaranteed.')));
  if(r.state==='preview')q('#status h3').textContent=t('表单检查','Form assessment');
  q('.hf-mobile span').textContent=q('#status h3').textContent;
  for(const box of host.querySelectorAll('.hf-field:not([hidden])')){
    const id=box.dataset.field;
    const records=plan.records.filter(x=>x.id===id);
    if(!records.length&&!box.dataset.leaves)continue;
    const key=JSON.stringify(records.map(a=>[a.leaf,a.index]));
    if(box.dataset.leaves!==key){
      box.dataset.leaves=key;
      box.querySelectorAll('.sh-quotes').forEach(x=>x.remove());
      box.querySelector('textarea')?.after(...records.map(a=>group(d,t,id,a.index,a.leaf)));
    }
  }
  // Never present the underlying form's predictions as the manual command's.
  const impacts=q('#impacts');
  if(edited){
    const risk=impacts.querySelector('[data-risk]');
    if(risk)risk.before(node('b','',t('表单风险（非手工稿判断）','Form risks only — manual edits not assessed')));
    const h=impacts.querySelector('h4');
    while(h.nextSibling&&!h.nextSibling.matches?.('details'))h.nextSibling.remove();
    h.textContent=t('手工命令不预测结果','No predictions for manual commands');
  }
  return plan;
}
