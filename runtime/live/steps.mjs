// Build-only lookup. Include only verified, exact parent and child identities.
// The links are help references, never argv, overrides or an execution graph.
import {resolveSlot} from '../v1/model.mjs';
import {esc as e,code,refText,formOf} from '../v1/shared.mjs';

export function wireSteps(rows) {
  const sources=rows.map(row=>({model:row.m,sha256:row.sha256}));
  const route=new Map(rows.flatMap(x=>x.commands.map(c=>[c.p,{app:x.app,version:x.version,slug:c.slug}])));
  for(const x of rows)for(const c of x.commands){
    const slots=formOf(c.p).slots??[];
    if(!slots.length)continue;
    const chain=[{...x.m.app,entry:c.p.id}];
    const links=slots.map(slot=>{
      const hit=resolveSlot(slot,sources,chain);
      const dest=hit.resolved?route.get(hit.entry):null;
      return {slot,hit,dest};
    });
    for(const u of c.uses)u.steps=links.filter(({slot})=>slot.uses.includes(u.s.key));
  }
}
const manual=(hit,t)=>!hit.declared?t('仅手工说明','Notes only'):
  hit.reason==='cycle'?t('循环引用，停止解析','Cycle: stopped'):
  hit.matched?t('未能唯一核实步骤入口','Unresolved target'):t('缺少此版本的步骤帮助','Exact help unavailable');
const name=target=>target.appName+' '+target.version+' '+target.entry;
const via=slot=>(slot.provided??[]).map(refText).join(', ');
const path=dest=>dest.app+'/'+dest.version+'/commands/'+dest.slug;
const note=t=>t('只展示当前用法涉及的步骤，实际启用条件见各步说明。查看帮助不会修改父流程。这里不自动转交步骤参数，也不授予覆盖权限。','Steps for this task only. Check each description for activation conditions. Reading help does not alter the parent, forward arguments or allow overrides.');
export function stepGuide(u,t){
  if(!u.steps?.length)return '';
  const content=u.steps.map(({slot,hit,dest})=>{
    const link=dest?'<a href="../../../../'+path(dest)+'/index.html" rel="noopener noreferrer" target="_blank">'+e(name(slot.target))+' ↗</a>':
      '<span>'+e(manual(hit,t))+(slot.target?' · '+e(name(slot.target)):'')+'</span>';
    const source=dest?'<small>'+t('描述修订 ','Revision ')+hit.revision+' · SHA-256 '+code(hit.sha256)+'</small>':
      hit.declared?'<small>'+e(hit.reason)+' · '+e(hit.chain.map(name).join(' → '))+'</small>':'';
    return '<li data-slot="'+e(slot.key)+'" data-resolution="'+(dest?'exact':'manual')+'"><div>'+code(slot.marker)+' '+link+'</div><p>'+e(slot.doc)+'</p>'+
      (via(slot)?'<p>'+t('由流程提供：','Supplied by the flow: ')+code(via(slot))+'</p>':'')+source+'</li>';
  });
  return '<details class="he-steps" data-steps-for="'+e(u.s.key)+'"><summary>'+t('步骤帮助','Step reference')+' · '+content.length+'</summary><p>'+note(t)+'</p><ol>'+content.join('')+'</ol></details>';
}

export function stepText(u){
  if(!u.steps?.length)return '';
  const t=(_,en)=>en;
  return '\n\n#### Step reference · '+u.steps.length+'\n\n'+note(t)+'\n\n'+u.steps.map(({slot,hit,dest})=>{
    const info=dest?'['+name(slot.target)+'](../../../'+path(dest)+'.md) · revision '+hit.revision+' · SHA-256 '+hit.sha256:
      manual(hit,t)+(hit.declared?' · '+hit.reason+' · '+hit.chain.map(name).join(' → '):'');
    return '- '+slot.marker+' · '+info+' — '+slot.doc+(via(slot)?' Supplied by the flow: '+via(slot)+'.':'');
  }).join('\n');
}
