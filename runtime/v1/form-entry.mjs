// The full Hub owns navigation, locale and visual layout. The signed-off local
// reader owns the model, editor state, judgments and logical bindings.
import {parseJSON,stringify} from './binding.mjs';
import {model} from './model.mjs';
import {draft,change,edit,panel as editorPanel,draw,usageHints} from './editor.mjs';
import {trans,actions,label,inputType} from './shared.mjs';
import {choose,follow,scope} from './shell.mjs';
import {controls as shellControls,attach,output} from './terminal.mjs';
import {modeBar,syncMode,requestMode,explain,advise} from './guidance.mjs';
const owner=new WeakMap();

export async function readEntry(bytes,sha256,id) {
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
    .map(x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==sha256)throw Error('SHA-256 mismatch');
  const source=model(parseJSON(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)));
  const entry=source.lookup(id);
  if(!entry)throw Error('Unknown entry');
  owner.set(entry,source.app);
  return entry;
}

// Keep optional inputs out of the active form until the reader explicitly
// adds them. A hidden default or a structural rule still reaches the engine.
export function partition(p,s,d,r) {
  const required=new Set(r.required.map(x=>x.input)), common=new Set(s.common.map(x=>x.input));
  const within=new Set(s.inputs.map(x=>x.input)), selected=new Set([...required,...Object.keys(d.fields)]);
  const rest=p.inputs.filter(x=>!selected.has(x.id));
  return {required,common,selected,hints:usageHints(p,s),
    guided:rest.filter(x=>within.has(x.id)).sort((a,b)=>Number(common.has(b.id))-Number(common.has(a.id))),
    advanced:rest.filter(x=>!within.has(x.id))};
}
export function matches(items,text) {
  const term=text.trim(), words=term.toLowerCase().split(/\s+/);
  const rank=i=>[i.id,...label(i).split(' / ')].includes(term)?0:1;
  return items.filter(i=>{
    const hay=[i.id,label(i),i.label,i.doc].join(' ').toLowerCase();
    return words.every(w=>hay.includes(w));
  }).sort((a,b)=>rank(a)-rank(b));
}
export function selectDraft(snapshot,sha256,entry,key,p) {
  const good=snapshot?.sha256===sha256&&snapshot?.entry===entry;
  const states=good?snapshot.states:new Map();
  const scenarios=actions(p);
  const choice=key||(good&&snapshot.key)||(scenarios.length===1&&scenarios[0].key);
  const s=scenarios.find(x=>x.key===choice);
  if(!s)throw Error('Unknown scenario');
  if(!states.has(s.key))states.set(s.key,draft());
  return {s,d:states.get(s.key),states};
}
function node(tag,cls,text) {
  const n=document.createElement(tag);
  n.className=cls;
  if(text!==undefined)n.textContent=text;
  return n;
}
const field=id=>'[data-field="'+CSS.escape(id)+'"]';
function pickers(host,s,d,parts,t){
  const target=host.querySelector('.hf-add');
  const before=new Map([...target.querySelectorAll('.hf-picker')].map(box=>[
    box.id,{scroll:box.querySelector('.hf-options').scrollTop,query:box.querySelector('input').value}]));
  target.replaceChildren();
  for(const [kind,items] of [['guided',parts.guided],['advanced',parts.advanced]]){
    if(!items.length)continue;
    const extra=kind==='advanced';
    if(extra&&!d.expert){
      const upgrade=node('button','hf-upgrade',t('专家模式：查看其他参数','Expert mode: see other inputs')+' ('+items.length+')');
      upgrade.type='button';upgrade.dataset.expertPicker='true';
      target.append(upgrade);
      continue;
    }
    const box=node('section','hf-picker');
    box.id='hf-'+kind;
    const heading=extra?t('本命令的其他参数','Other inputs for this command'):t('添加用法内参数','Add task inputs');
    const title=node('h4','',heading),count=node('span','hf-count');
    title.append(count);
    box.append(title);
    if(extra){
      box.append(node('p','hf-note',s.inputScope==='closed'?
        t('这些参数不属于该用法。改变调用时将转为自定义草稿，不沿用原结果。','Outside this task. Changes to the call create a custom draft without the original predictions.'):
        t('这些参数是否适用尚未核实。改变调用后不沿用原结果。','Applicability is unconfirmed. Changes to the call withhold the original predictions.')));
    }
    const input=node('input','hf-search'), list=node('div','hf-options');
    input.type='search';
    input.placeholder=t('搜索参数名、别名或说明','Search option names, aliases and descriptions');
    input.setAttribute('aria-label',heading+' · '+input.placeholder);
    list.id=box.id+'-list';
    input.setAttribute('aria-controls',list.id);
    input.value=before.get(box.id)?.query??d.queries?.[kind]??'';
    input.addEventListener('input',()=>{(d.queries??={})[kind]=input.value;});
    function redraw(){
      const shown=matches(items,input.value);
      count.textContent=String(shown.length)+' / '+items.length;
      list.replaceChildren();
      for(const i of shown){
        const row=node('div','hf-option'),desc=node('div','hf-option-title');
        row.dataset.option=i.id;
        desc.append(node('code','',label(i)));
        if(parts.common.has(i.id))desc.append(node('small','',t('常用','Common')));
        if(!extra&&(parts.hints.grouped.has(i.id)||parts.hints.guarded.has(i.id)))
          desc.append(node('small','',t('按条件填写','Check conditions')));
        desc.append(node('span','',i.label),node('small','',inputType(i,t)));
        const add=node('button','',t('添加','Add'));
        add.dataset.add=i.id;
        add.setAttribute('aria-label',add.textContent+' '+label(i));
        row.append(desc,add);list.append(row);
      }
      if(!shown.length)list.append(node('p','hf-note',t('没有匹配的参数。','No matching inputs.')));
    }
    input.addEventListener('input',redraw);
    box.append(input,list);target.append(box);
    redraw();list.scrollTop=before.get(box.id)?.scroll??0;
  }
}

function arrange(host,p,s,d,t){
  const source=document.createElement('template');
  source.innerHTML=editorPanel(p,s,t);
  const take=sel=>source.content.querySelector(sel);
  const top=node('div','hf-top'),bar=node('div','hf-bar');
  const selector=take('#change'),caption=node('label','',t('选择用法','Choose a task'));
  selector.id=caption.htmlFor='hf-scenario';
  bar.append(caption,selector);
  const examples=node('div','hf-examples');
  for(const eg of source.content.querySelectorAll('.eg')){
    const details=node('details','hf-inspect'),wrap=node('div','hf-example');
    details.append(node('summary','',eg.querySelector('b').textContent),eg.querySelector('p'),eg.querySelector('div'));
    const replace=eg.querySelector('[data-op=adopt]'),merge=eg.querySelector('[data-op=merge]');
    replace.dataset.exampleMode='replace';merge.dataset.exampleMode='merge';
    wrap.append(details,replace,merge);examples.append(wrap);
  }
  top.append(bar,examples,node('p','hf-context',s.doc));
  const work=node('div','hf-workspace'),inputs=node('section','hf-input-panel'),mobile=node('div','hf-mobile');
  inputs.tabIndex=-1;
  mobile.innerHTML='<span></span><button data-op="preview">'+t('查看判断','See preview')+'</button>';
  const heading=take('.split'),controls=take('#controls'),stream=take('#stream');
  controls.className='hf-fields';stream.className='hf-env';stream.tabIndex=-1;
  const stepHelp=[...host.closest('.book').querySelectorAll('#usages [data-steps-for]')].find(el=>el.dataset.stepsFor===s.key);
  inputs.append(mobile,heading,modeBar(t),stream);
  if(stepHelp){
    const view=stepHelp.cloneNode(true);
    view.open=!!d.showSteps;
    view.addEventListener('toggle',()=>{if(view.isConnected)d.showSteps=view.open;});
    inputs.append(view);
  }
  inputs.append(controls,node('div','hf-add'));
  const side=node('aside','hf-preview-panel'),terminal=node('section','hf-terminal');
  terminal.tabIndex=-1;
  const actions=take('.verdict .actions'),impacts=take('#impacts');
  actions.className='hf-actions';impacts.className='hf-results';
  const {area,more}=shellControls(t,actions,take('#notes'));
  more.open=!!d.showArgs;
  more.addEventListener('toggle',()=>{if(more.isConnected)d.showArgs=more.open;});
  terminal.append(area,take('#status'),more);
  const back=node('button','hf-back',t('返回输入','Back to inputs'));back.dataset.op='back';
  side.append(terminal,back,impacts);
  work.append(inputs,side);host.replaceChildren(top,work);
  if(d.manual!==null)host.querySelector('[data-op=manual]').textContent=t('收起笔记','Hide notes');
}

function decorate(host,parts,t){
  const controls=host.querySelector('#controls');
  const extra=controls.querySelector('#extra');
  if(extra)extra.replaceWith(...extra.querySelectorAll('.field'));
  for(const box of controls.querySelectorAll('.field')){
    const id=box.dataset.field;
    box.hidden=!parts.selected.has(id);
    box.classList.add('hf-field');
    if(box.hidden)continue;
    box.dataset.active='true';
    box.dataset.role=parts.required.has(id)?'required':'added';
    const head=box.querySelector('.split'),omit=box.querySelector('[data-op=omit]');
    head.classList.add('hf-field-head');
    head.querySelector('small').classList.add('hf-role');
    if(omit&&!parts.required.has(id)){
      omit.textContent=t('移除','Remove');head.append(omit);
    }
    box.querySelector('.input-state').classList.add('hf-field-state');
    box.querySelector('p').classList.add('hf-description');
    box.querySelector('details').classList.add('hf-doc');
    for(const row of box.querySelectorAll('.row')){
      const down=node('button','', '↓');
      down.dataset.op='down';down.setAttribute('aria-label',t('下移','Move down'));
      down.disabled=!row.nextElementSibling?.matches('.row');
      const remove=row.querySelector('[data-op=remove]');
      remove.before(down);
      if(parts.required.has(id)&&!row.previousElementSibling&&down.disabled)remove.disabled=true;
    }
  }
  if(!parts.selected.size)controls.append(node('p','hf-note',t('尚未添加参数。请先查看判断提示，或采用示例试填。','No inputs added. Check the guidance or start from an example.')));
}

function jump(target){
  if(!target)return;
  target.scrollIntoView({block:'nearest',behavior:'instant'});
  target.focus({preventScroll:true});
}

function annotate(host,p,s,d,r,t) {
  host.dataset.mode=r.scope;
  const q=sel=>host.querySelector(sel);
  const status=q('#status');
  status.querySelector('h3').classList.add('hf-status');
  syncMode(host,p,s,d,r,t);
  q('.hf-mobile span').textContent=status.querySelector('h3').textContent;
  for(const box of host.querySelectorAll('.field:not([hidden])')){
    box.dataset.problem=String(box.classList.contains('bad'));
  }
  status.querySelector('.diagnostics').classList.add('hf-problems');
  // A choice between two inputs is not two mandatory inputs. Highlight the
  // exact simple alternatives returned by the engine, not a guessed minimum.
  const choices=new Set();
  for(const rule of r.rules){
    if(rule.status!=='fail'||rule.severity!=='error')continue;
    for(const cause of rule.check.causes){
      if(!cause.alternatives?.every(a=>a.length===1&&a[0].refs.length===1&&a[0].op==='defined'))continue;
      const ids=cause.alternatives.map(a=>a[0].refs[0]);
      const pick=ids.map(id=>q('[data-add="'+CSS.escape(id)+'"]'));
      if(pick.some(button=>!button?.closest('#hf-guided'))||choices.has(ids.join('/')))continue;
      choices.add(ids.join('/'));
      const row=node('p','hf-scope',t('请选择一项输入：','Choose an input: '));
      for(const button of pick){
        const action=node('button','hf-jump',label(p.inputs.find(i=>i.id===button.dataset.add)));
        action.onclick=()=>button.click();
        row.append(' ',action);
      }
      status.querySelector('.diagnostics').before(row);
    }
  }
  for(const li of status.querySelectorAll('li')){
    const diag=li.querySelector('small').textContent.split('/');
    const conflict=explain(li,diag,p,s,d,r,t);
    const ids=diag.slice(diag[1]==='input'?2:3);
    const context=diag[1]==='stream'||(diag[1]==='use'&&diag[2]==='interaction');
    const id=context?undefined:conflict?conflict.id:ids.find(k=>p.inputs.some(i=>i.id===k));
    const items=d.fields[id]?.items;
    const first=items?.findIndex(item=>!item.explicit);
    const index=diag[1]==='input'&&/^\d+$/.test(diag[3])?Number(diag[3]):first;
    const missing=id&&index>=0?q(field(id)+' [data-value][data-row="'+index+'"]'):null;
    const target=id?missing??q(field(id)+' [data-value]')??q(field(id)+' [data-op=omit]'):null;
    const picker=id&&q('[data-add="'+CSS.escape(id)+'"]');
    const dest=picker||(target&&!target.closest('[hidden]')?target:null)||(context?q('#stream'):null);
    if(!dest)continue;
    const text=id?label(p.inputs.find(i=>i.id===id)):t('输入环境','Input context');
    const button=node('button','hf-jump',text);
    button.onclick=()=>{
      if(picker){
        const container=picker.closest('details');
        if(container)container.open=true;
      }
      jump(dest);
    };
    if(li.firstElementChild?.matches('code')&&(!conflict||conflict.name===text))li.firstElementChild.replaceWith(button);
    else li.prepend(button,' · ');
  }
  if(r.scope!=='guided')status.querySelector('.split code').className='hf-scope';
  for(const el of host.querySelectorAll('[data-result]'))el.classList.add('hf-result');
}

export async function mount(panel,host) {
  const {v1:sha256,entry,source}=panel.dataset;
  const url=new URL(source,location.href);
  if(url.origin!==location.origin)throw Error('Expected a local source');
  const p=await readEntry(globalThis.liveBytes(sha256,entry),sha256,entry);
  if(!host.isConnected)return;
  const t=trans(document.documentElement.lang.slice(0,2)), q=sel=>host.querySelector(sel);
  let {s,d,states}=selectDraft(host.atlasResume,sha256,entry,host.atlasInitialKey,p);
  let report,epoch=0;
  host.dataset.v1=sha256;
  host.atlasSnapshot=()=>({states,key:s.key,sha256,entry});
  function paint(rebuild=false){
    epoch++;
    q('#copy-shell').disabled=true;
    const controls=q('#controls'),first=controls.firstElementChild;
    const hiddenNotes=q('#notes').hidden;
    const open=[...controls.querySelectorAll('.hf-doc[open]')].map(el=>el.closest('[data-field]').dataset.field);
    const inspected=!!q('#impacts details')?.open;
    report=null;
    const copy=q('#copy');
    copy.textContent=t('复制参数数组','Copy argument array');
    copy.disabled=true;
    try {
      const r=draw(host,p,s,t,d,rebuild);
      q('#notes').hidden=hiddenNotes||d.manual===null;
      q('[data-op=manual]').textContent=q('#notes').hidden?t('手写笔记','Manual notes'):t('收起笔记','Hide notes');
      if(rebuild||first!==controls.firstElementChild){
        const parts=partition(p,s,d,r);
        decorate(host,parts,t);
        attach(host,p,d,t);
        pickers(host,s,d,parts,t);
        for(const id of open)q(field(id)+' details').open=true;
      }
      annotate(host,p,s,d,r,t);
      const plan=output(host,owner.get(p),p,d,r,t);
      advise(host,plan,d,r,t);
      if(inspected)q('#impacts details').open=true;
      report=r;
    } catch(e) {
      copy.disabled=true;
      q('#copy-shell').disabled=true;
      q('#shell-command').value=d.terminal??'';
      q('.sh-argv').replaceChildren();
      q('.sh-warning').hidden=true;
      q('#status').textContent=t('输入暂时无法判断，请核对值与类型。','Check input values and types.');
      q('#impacts').replaceChildren();q('.hf-mobile span').textContent=q('#status').textContent;
      throw e;
    }
  }
  function refresh(){
    arrange(host,p,s,d,t);
    q('#notes').hidden=d.manual===null;
    paint(true);
  }
  host.addEventListener('change',e=>{
    if(e.target.id!=='hf-scenario')return;
    const key=e.target.value;
    if(key===s.key)return;
    const next=selectDraft(host.atlasSnapshot(),sha256,entry,key,p);
    s=next.s;d=next.d;
    refresh();q('#hf-scenario').focus({preventScroll:true});
  });
  host.addEventListener('input',e=>{
    const el=e.target;
    if(el.id==='shell-command'){
      d.terminal=el.value;paint();return;
    }
    if(el.hasAttribute('data-quote')&&el.checked){
      choose(d,el.dataset.quote,el.dataset.index,el.dataset.leaf,el.value);
      paint();return;
    }
    if(el.id==='manual-text'){d.manual=el.value;return;}
    if(el.id==='stdin')d.stdin=el.checked;
    else if(el.hasAttribute('data-cap'))d.available=[...host.querySelectorAll('[data-cap]:checked')].map(x=>x.dataset.cap);
    else if(el.hasAttribute('data-value')){
      const id=el.dataset.value;
      if(scope(p.inputs.find(i=>i.id===id))==='record')follow(d,p,s,id,'record-edit');
      edit(d,id,el.value,el.dataset.row);
    }
    else return;
    paint();
  });
  host.addEventListener('click',async e=>{
    if(e.target.id==='restore-shell'){d.terminal=null;paint();return;}
    if(e.target.id==='copy-shell'){
      const button=e.target,box=q('#shell-command'),version=epoch;
      if(!report||button.disabled||!box.value)return;
      try{
        await navigator.clipboard.writeText(box.value);
        if(version===epoch)button.textContent=t('已复制','Copied');
      }catch{
        if(version!==epoch)return;
        box.focus({preventScroll:true});box.select();
        button.textContent=t('请手动复制','Copy selection');
      }
      return;
    }
    const btn=e.target.closest('[data-mode-choice],[data-expert-picker],[data-switch]');
    if(btn){
      if(requestMode(host,p,s,d,btn,report,t)){
        paint(true);
        if(btn.dataset.expertPicker)jump(q('#hf-advanced input'));
        else q('[data-mode-choice='+(d.expert?'expert':'standard')+']').focus({preventScroll:true});
      }
      return;
    }
    const el=e.target.closest('[data-op],[data-add]');
    if(!el||el.disabled)return;
    const op=el.dataset.op,id=el.dataset.add??el.closest('[data-field]')?.dataset.field;
    if(op==='preview')return jump(q('.hf-terminal'));
    if(op==='back')return jump(q('.hf-input-panel'));
    if(op==='copy'){
      if(!report?.words||report.collisions.length)return;
      const sent=report;
      try{await navigator.clipboard.writeText(stringify(sent.words));if(sent===report)el.textContent=t('已复制','Copied');}
      catch{
        if(sent!==report)return;
        const text=node('textarea','');text.readOnly=true;text.value=stringify(sent.words);
        q('.sh-argv').append(text);text.select();el.textContent=t('请手动复制','Copy the selection');
      }
      return;
    }
    if(op==='manual'){
      const notes=q('#notes');
      if(d.manual===null)d.manual='';
      notes.hidden=!notes.hidden;
      el.textContent=notes.hidden?t('手写笔记','Manual notes'):t('收起笔记','Hide notes');
      if(!notes.hidden)jump(q('#manual-text'));
      return;
    }
    const old=id&&q(field(id)),y=old&&!old.hidden?old.getBoundingClientRect().top:null;
    const n=Number(el.dataset.n??el.closest('[data-item]')?.dataset.item);
    if(op==='reset'){d.expert=false;d.queries={};}
    d.switchPending=false;
    follow(d,p,s,id,op,n);
    if(el.hasAttribute('data-add')){
      if(!old?.hidden||Object.hasOwn(d.fields,id))return;
      if(old.querySelector('.list'))change(d,p,s,id,'append');
      else edit(d,id,'','');
    } else if(op==='down')change(d,p,s,id,'up',n+1);
    else change(d,p,s,id,op,n);
    paint(true);
    const box=id&&q(field(id));
    if(box&&!box.hidden){
      if(y!==null)window.scrollBy({top:box.getBoundingClientRect().top-y,behavior:'instant'});
      if(op==='append'||el.hasAttribute('data-add'))jump([...box.querySelectorAll('[data-value]')].at(-1));
      else if(op==='up'||op==='down')box.querySelector('[data-row="'+(op==='up'?n-1:n+1)+'"]')?.focus({preventScroll:true});
    }
  });
  refresh();
  host.dataset.ready='true';
}
