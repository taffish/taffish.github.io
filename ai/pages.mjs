import assert from 'node:assert/strict';
import {stringify as exact} from '../runtime/v1/binding.mjs';
import {refText} from '../runtime/v1/shared.mjs';
import {size,CAP,lines,title,plain,block,splitItems,noteParts,rule,paramBrief,paramDetail,result,effect,gap,scenario,stdinNote} from './text.mjs';
import {safe} from '../common.mjs';

const joined=arr=>arr.filter(Boolean).join('\n');
const loc=(r,c)=>'../../../../en/app.html?'+new URLSearchParams({app:r.v.app,version:r.v.version,command:c.slug});
const identity=r=>[r.key,r.item.profile,'rev '+r.item.revision,r.item.status,r.item.sha256].join(' · ');
const detailBudget=12400;

function continuation(write,stem,head,items){
  const name=i=>stem+(i?'.more'+(i+1):'')+'.md';
  const budget=Math.min(detailBudget,CAP-size(head)-2*size(stem)-180);
  const groups=splitItems(items.flatMap(item=>noteParts(item,budget)),budget);
  groups.forEach((part,i)=>{
    const pager=groups.length>1?'Part '+(i+1)+'/'+groups.length+'. Read all parts before concluding. '+
      (i?'[Start]('+name(0)+') ':'')+(i+1<groups.length?'[Next]('+name(i+1)+')':'End.'):'';
    const body=joined([head,pager,...part])+'\n';
    assert(size(body)<=CAP,name(i));
    write(name(i),body);
  });
  return name(0);
}
function sheetSet(write,r,stem,owner,items){
  // Measure after indentation. Keep every record ID mapped to its first page,
  // even if the definition alone needs a chain of continuation pages.
  const groups=splitItems(items.map(block),7600,{isolateLarge:true});
  const head='# '+owner+' · parameter reference\n\n'+identity(r)+'\n\n[Version](../index.md) · Read the selected entry and use for requirements. '
    +'A nullable type can still be required. Examples are not defaults.';
  const links=new Map();
  let offset=0;
  for(const [index,group] of groups.entries()){
    const name=continuation(write,stem+'.p'+(index+1),head,group);
    for(const _ of group)links.set(items[offset++],name);
  }
  return links;
}

// Reuse only identical full definitions (including bindings) in the SAME version.
// No cross-version lookup. Even if the CLI id matches, different definitions
// get a separate page group with an unambiguous record number.
function parameterPages(r,write){
  const pool=new Map(),defs=new Map();
  for(const c of r.commands)for(const i of c.p.inputs){
    const key=exact(i);
    if(!pool.has(key))pool.set(key,{i,n:0});
    const d=pool.get(key);
    d.n++;defs.set(i,d);
  }
  const shared=[...pool.values()].filter(d=>d.n>1);
  function assign(group,stem,label){
    const items=group.map((d,k)=>{
      d.id=k+1; d.body='['+d.id+'] '+paramDetail(d.i);
      return d.body;
    });
    const links=sheetSet(write,r,stem,label,items);
    for(const d of group)d.name=links.get(d.body);
  }
  assign(shared,'_shared','Shared definitions');
  for(const c of r.commands){
    assign(c.p.inputs.map(i=>defs.get(i)).filter(d=>d.n===1),c.slug,title(c.p.id));
  }
  return {shared:shared.length,table(c){
    let file='';
    const groups=[],sheets=new Map();
    for(const i of c.p.inputs){
      const d=defs.get(i);
      if(!sheets.has(d.name))sheets.set(d.name,{name:d.name,ids:[],records:[]});
      sheets.get(d.name).ids.push(i.id);
      sheets.get(d.name).records.push(d.id);
      if(d.name!==file)groups.push('\n[Parameters]('+d.name+')');
      file=d.name;
      groups[groups.length-1]+='\n    ['+d.id+'] '+paramBrief(i);
    }
    return {groups,sheets:[...sheets.values()]};
  }};
}

function slotInfo(c){
  const steps=new Map();
  for(const u of c.uses)for(const st of u.steps??[])steps.set(st.slot.key,st);
  return [...steps.values()].map(({slot,hit,dest})=>{
    const {target}=slot;
    const label=target?title(target.appName+' '+target.version+' '+target.entry):'Manual';
    const link=dest?'['+label+'](../../../'+safe(dest.app)+'/'+safe(dest.version)+'/commands/'+safe(dest.slug)+'.md) · rev '+hit.revision+' · '+hit.sha256:label+' (exact help unavailable)';
    return link+'\n'+block(slot.marker+' · '+slot.uses.join(', ')+': '+slot.doc+
      (slot.provided?.length?' Supplied by flow: '+slot.provided.map(refText).join(', '):''));
  });
}
function outline(p,f){
  const cov=p['taffish:coverage']??{};
  const status=Object.entries(cov).filter(([,s])=>['complete','partial','unknown'].includes(s)).map(([k,v])=>k+'='+v);
  const risk=(f.effects??[]).map(effect);
  const gaps=(cov.gaps??[]).map(gap);
  const stream=Object.entries(p['taffish:streams']??{}).map(([key,v])=>key+': '+(v.role??'')+' '+(v.doc??''));
  const checks=(f.rules??[]).map(rule);
  return [
    ...(checks.length?['## Entry rules',...checks.map(block)]:[]),
    '## Conditional results · match use keys first',
    ...(f.results??[]).map(x=>block(result(x))),
    ...(!f.results?.length?['No result cards; this does not imply no output.']:[]),
    ...stream.map(block),
    ...(risk.length?['## Possible writes / changes',...risk.map(block)]:[]),
    ...(status.length?['Coverage: '+status.join(', ')]:[]),...gaps.map(block)
  ];
}
function writeCommand(r,c,table,write){
  const p=c.p,f=p['taffish:form'],slug=c.slug;
  const back='[Command]('+slug+'.md) · [Version](../index.md)';
  const heading='# '+title(p.baseCommand.join(' '))+' · '+title(p.id);
  const subhead=heading+'\n'+identity(r)+'\n\n'+back+' · Fetch entry checks and risks before using examples.';
  const add=(stem,items)=>continuation(write,slug+'.'+stem,subhead,items);
  const details=block(lines([p.label,[f.entry?.origin,f.entry?.dispatch,f.entry?.kind].filter(Boolean).join(' / '),
    f.aliases?.length?'Aliases: '+f.aliases.join(', '):null,stdinNote(p)]));
  const intro=joined([heading,identity(r),
    '[Version, CWL & evidence](../index.md) · [Web]('+loc(r,c)+')',
    size(details)>4000?'[Entry details]('+add('details',[details])+')':details,
    'Examples are data, not defaults or executions. Map resources. Inputs ≠ required. Check conditions and risks; custom values can invalidate predictions.',
    null]);
  const slots=slotInfo(c);
  const shared=outline(p,f);
  if(slots.length)shared.push('## Flow steps · help only; no forwarding or override permission',...slots);
  const {groups:parameters,sheets}=table(c);
  const summary=block(p.doc!==p.label?p.doc:'');
  const uses=c.uses.map(({s})=>scenario(s,p,false));
  const needed=joined([intro,summary,...shared,...uses,...parameters]);
  // For a long command the entry is a table of contents. Share checks and
  // results once and point to the chosen use instead of reprinting every branch.
  const chunks=[intro];
  if(size(summary)<1050||size(needed)<10500)chunks.push(summary);
  else chunks.push('[Entry notes]('+add('notes',[summary])+')');
  const useLinks=c.uses.map(({s},i)=>listed('[Use: '+title(s.key)+']('+slug+'.u'+(i+1)+'.md)',title(s.label)));
  const split=size(needed)>11000&&(uses.length>1||size(joined(uses))>4400);
  c.reading={parameters:sheets,uses:uses.map((s,i)=>split?add('u'+(i+1),[s]):slug+'.md')};
  if(split){
    if(size(joined(useLinks))>4000||size(joined([...chunks,...useLinks]))>11000)
      chunks.push('[Choose use]('+add('uses',useLinks)+')');
    else chunks.push(...useLinks);
  }else chunks.push(...uses);
  if(size(joined([...chunks,...shared]))>11200){
    chunks.push('[Required reading: rules, results, risks and steps]('+add('checks',shared)+')');
  }else chunks.push(...shared);
  if(parameters.length){
    const ph='## Parameter IDs · open each group for details';
    if(size(joined([...chunks,ph,...parameters]))>13000){
      // Each parameter group opens a bounded sheet. Keep the heading with its first record.
      const pagename=add('fields',[ph,...parameters]);
      chunks.push('[Parameter index]('+pagename+')');
    }else chunks.push(ph,...parameters);
  }
  write(slug+'.md',joined(chunks)+'\n');
}

// Keep navigation atomic. The destination always carries the complete label.
function listed(link,caption){
  const line=link+' '+caption;
  return size(line)<=detailBudget?line:link;
}

export function book(r,write){
  const {v,item,commands,key,doc}=r;
  const href='../../../en/app.html?'+new URLSearchParams({app:v.app,version:v.version});
  const src=v.repository,commit=v.raw.source.commit;
  assert.match(src,/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/);
  assert.match(commit,/^[a-f0-9]{40}$/);
  const head=joined(['# '+key+' · '+v.kind,
    '[Reproduction notes](reproduce.md) · [Blank local record](../../../data/'+key+'/record.json) · Check actual installation and outputs locally.',
    '[All versions](../index.json) · [Hub]('+href+') · [Source]('+src+'/tree/'+commit+')'+
    (item.original_help?' · [Original help]('+item.original_help+')':''),
    item.example_reports?.length?'Public examples ('+
      (item.example_reports[0].role==='compiler'?'compiled by':'generated by')+' this release; not your results): '+
      item.example_reports.map(r=>'['+title(r.title)+']('+r.url+')'+(r.kind==='supplement'?' (supplement)':'')).join(' · '):null,
    block(lines([plain(v.summary),'Install: taf install '+v.app+' '+v.version,
      'Versioned launcher: '+(item.versioned_launcher??'unconfirmed')+' (check the installation)',
      'Unpinned alias: '+v.command+' (may resolve to another version)',
      v.platform?.length?'Indexed: '+v.platform.join(', '):null]))]);
  if(!v.help){
    const reason={missing:'No interface matches this exact version.',unknown:'Interface availability has not been verified.',
      conflict:'The Index reports conflicting interface bindings.'}[item.status]??'Interface availability has not been verified.';
    write('index.md',head+'\n'+reason+' Never substitute another version.\n');return 0;
  }
  const data='../../../data/'+key+'/';
  const common=joined([head,
    '[Entry, use and parameter IDs](lookup.json) · Follow the entry guide for checks and risks.',
    identity(r),
    '[Original CWL, gzip]('+data+'interface.cwl.gz) · [Provenance]('+data+'provenance.json)'+
      (v.manifest.review_sha256?' · [Review & attribution]('+data+'review.json)':''),
    'Entry coverage: '+doc['taffish:entryCoverage']+'. These are base words, not complete shell commands. Pin the version. One example per use; see the CWL for all examples and bindings.']);
  const entries=commands.map(({p,slug})=>{
    const a=p['taffish:form'].aliases;
    return listed('- ['+title(p.baseCommand.join(' '))+'](commands/'+slug+'.md)',
      title(p.label??p.id)+(a?.length?' · aliases: '+title(a.join(', ')):''));
  });
  continuation(write,'index',common,entries);
  const page=(name,body)=>write('commands/'+name,body);
  const defs=parameterPages(r,page);
  for(const c of commands)writeCommand(r,c,defs.table,page);
  return defs.shared;
}
