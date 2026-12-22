import assert from 'node:assert/strict';
import {CAP,size} from './text.mjs';

// Core constructs its artifact from command.name, version and release.
// The public name alone never proves which launcher is installed locally.
export function edition(v,record,doc){
  const {command,app,version,repository,raw,manifest:m}=v;
  assert.equal(command,'taf-'+app);
  assert.match(command,/^taf-[A-Za-z0-9_][A-Za-z0-9_.-]*$/);
  assert.match(version,/^[A-Za-z0-9][A-Za-z0-9._+-]*-r[1-9][0-9]*$/);
  if(record.version!==undefined||record.release!==undefined)
    assert.equal(version,record.version+'-r'+record.release,'Version components disagree with the Index key');
  const launcher=command+'-v'+version;
  const commit=raw.source.commit,help=raw.paths?.help;
  assert.match(commit,/^[a-f0-9]{40}$/);
  assert.match(repository,/^https:\/\/github\.com\/taffish\/[\w.-]+$/);
  const valid=typeof help==='string'&&help.split('/').every(s=>/^[\w.-]+$/.test(s)&&s!=='.'&&s!=='..');
  const data='../../data/'+app+'/'+version+'/';
  const path='/apps/'+app+'/'+version+'/';
  return {command,versioned_launcher:launcher.length<=255?launcher:null,source_commit:commit,
    original_help:valid?repository+'/blob/'+commit+'/'+help:null,landing:{en:'/en'+path,zh:'/zh'+path},
    status:m?.source??v.bindingStatus??'unknown',binding:m?.binding??null,
    provenance:m?data+'provenance.json':null,review:m?.review_sha256?data+'review.json':null,
    redistribution:m?.redistribution??null,entry_coverage:doc?.['taffish:entryCoverage']??null,
    lookup:m?version+'/lookup.json':null,worksheet:data+'record.json'};
}

const schema='taffish-hub-lookup/1';
const pageName=i=>i===1?'lookup.json':'lookup.'+i+'.json';
const bytes=o=>size(JSON.stringify(o));
const metadata=({source_commit,profile,revision,sha256,status,binding})=>({source_commit,profile,revision,sha256,status,binding});

// Existing hrefs remain relative to this lookup page. A hint labels the
// same file within the build; it is not a domain or deployment prefix.
function readingList(app,entries){
  const shared={};
  for(const entry of entries){
    for(const href of [entry.guide,...Object.values(entry.uses),...entry.parameters.map(p=>p.guide)]){
      if(href.startsWith('../read/'))shared[href]='/ai/'+app+'/'+href.slice(3);
    }
  }
  return Object.keys(shared).length?{entries,shared_paths:shared}:{entries};
}

// Split only at boundaries between aliases, scenarios or complete parameter
// groups. Consumers concatenate fragments by the *original* entry ID.
function* fragments(e,budget,app){
  if(bytes(readingList(app,[e]))<=budget){yield e;return}
  const uses=Object.entries(e.uses);
  const field=uses.length>=e.parameters.length&&uses.length>=e.aliases.length?'uses':
    e.parameters.length>=e.aliases.length?'parameters':'aliases';
  const values=field==='uses'?uses:e[field];
  assert(values.length>1,'One lookup record exceeds the page limit: '+e.id);
  const half=Math.floor(values.length/2);
  const left=values.slice(0,half),right=values.slice(half);
  const part=items=>field==='uses'?Object.fromEntries(items):items;
  yield*fragments({...e,[field]:part(left)},budget,app);
  yield*fragments({id:e.id,guide:e.guide,aliases:[],uses:{},parameters:[],[field]:part(right)},budget,app);
}

export function emitLookup(r,refs,write){
  if(!r.item.lookup)return;
  const header={schema,app:r.v.app,version:r.v.version,...metadata(r.item)};
  const budget=CAP-bytes(header)-140;
  const pages=[[]];
  // Shared sheets move during packing. Record their final, exact URLs.
  const target=file=>refs.has(file)?refs.get(file).replace(/^\.\.\/\.\.\/read\//,'../read/'):'commands/'+file;
  for(const c of r.commands){
    const entry={id:c.p.id,aliases:c.p['taffish:form'].aliases??[],guide:target(c.slug+'.md'),
      uses:Object.fromEntries(c.uses.map(({s},i)=>[s.key,target(c.reading.uses[i])])),
      parameters:c.reading.parameters.map(({name,ids,records})=>({guide:target(name),ids,records}))};
    for(const piece of fragments(entry,budget,header.app)){
      if(bytes(readingList(header.app,[...pages.at(-1),piece]))>budget)pages.push([]);
      pages.at(-1).push(piece);
    }
  }
  pages.forEach((entries,i)=>{
    const body=JSON.stringify({...header,page:i+1,pages:pages.length,
      next:i+1<pages.length?pageName(i+2):null,...readingList(header.app,entries)});
    assert(size(body)<=CAP,'Oversized lookup '+r.key);
    write('ai/'+r.key+'/'+pageName(i+1),body);
  });
}

export function verifyEdition(item,link){
  assert.match(item.source_commit,/^[0-9a-f]{40}$/);
  assert.equal(item.versioned_launcher,(item.command+'-v'+item.version).length<=255?item.command+'-v'+item.version:null);
  if(item.original_help){
    assert(item.original_help.includes('/blob/'+item.source_commit+'/'));
    link(item.original_help);
  }
  for(const lang of ['en','zh']){
    assert.equal(item.landing[lang],'/'+lang+'/apps/'+item.command.slice(4)+'/'+item.version+'/');
    link(item.landing[lang]);
  }
  assert.equal(!!item.provenance,!!item.interface);
  assert.equal(!!item.lookup,!!item.interface);
  assert.equal(['missing','unknown','conflict'].includes(item.status),!item.interface);
  if(item.lookup)assert.equal(item.lookup,item.version+'/lookup.json');
  // Older app/1 directories only expose the worksheet through the guide.
  if(Object.hasOwn(item,'worksheet')){
    assert.equal(item.worksheet,'../../data/'+item.command.slice(4)+'/'+item.version+'/record.json','Unexpected worksheet URL');
    link(item.worksheet);
  }
  for(const target of [item.provenance,item.review,item.lookup])if(target)link(target);
}

export function verifyLookup(o,path,link,json){
  assert.equal(o.schema,schema);
  assert(bytes(o)<=CAP);
  assert(Number.isSafeInteger(o.page)&&Number.isSafeInteger(o.pages)&&o.page>0&&o.page<=o.pages);
  assert.equal(path,'ai/'+o.app+'/'+o.version+'/'+pageName(o.page));
  const app=json('ai/'+o.app+'/index.json');
  const item=app.versions.find(v=>v.version===o.version);
  assert(item?.lookup&&app.app===o.app);
  assert.deepEqual(metadata(o),metadata(item));
  assert.equal(o.next,o.page<o.pages?pageName(o.page+1):null);
  if(o.next)link(o.next);
  const shared={};
  const sheet=href=>{
    assert.match(href,/^(?:commands\/[\w.+-]+|\.\.\/read\/[a-f0-9]{24})\.md$/);
    if(href.startsWith('../'))shared[href]=new URL(href,'https://build.invalid/'+path).pathname;
    link(href);
  };
  for(const entry of o.entries){
    assert.match(entry.id,/^#.+/);
    sheet(entry.guide);
    for(const href of Object.values(entry.uses))sheet(href);
    for(const field of entry.parameters){
      sheet(field.guide);
      assert.equal(field.ids.length,field.records.length);
      assert(field.records.every(i=>Number.isSafeInteger(i)&&i>0));
    }
  }
  if(Object.hasOwn(o,'shared_paths'))assert.deepEqual(o.shared_paths,shared,'Shared lookup paths must resolve exactly');
}
