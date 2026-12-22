import {crc32,deflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {sha} from '../common.mjs';
import {collect} from '../ingest/index.mjs';

export const json=o=>Buffer.from(JSON.stringify(o));
export const descriptor=(bytes,path)=>({...(path?{path}:{}),bytes:bytes.length,sha256:sha(bytes)});
const name='fixture',version='1.0.0-r1',command='taf-'+name,repository='https://github.com/taffish/fixture';
export const description={
  cwlVersion:'v1.2',$namespaces:{taffish:'https://taffish.com/ns/cwl#'},
  'taffish:profile':'help-v1','taffish:status':'ready','taffish:baseLanguage':'en','taffish:revision':1,
  'taffish:app':{appName:name,version,repository,command},
  'taffish:entryCoverage':'complete','taffish:entryBasis':'Fixture only.',
  'taffish:evidence':[{key:'proof',doc:'Fictional. No installed package.'}],
  class:'CommandLineTool',id:'#main',label:'Check fixture',doc:'Display version.',
  baseCommand:[command,'--version'],inputs:[],outputs:[],
  'taffish:coverage':{basis:'Test double.',inputs:'complete',outputs:'complete',bindings:'complete',
    rules:'complete',scenarios:'complete',results:'complete',effects:'complete'},
  'taffish:form':{entry:{origin:'taffish-wrapper',dispatch:'host'},results:[],scenarios:[{
    key:'version',level:'basic',kind:'query',label:'Version',doc:'Read the version.',
    context:{stdin:'unused'},inputScope:'closed',inputs:[],common:[],results:[],evidence:['proof'],
    examples:[{key:'empty',doc:'No input.',completeness:'complete',context:{stdin:{provided:false}},values:[]}]
  }]}
};


// Produce small transport fixtures independently of the reader.
export function archive(rows){
  const locals=[],dir=[];let offset=0;
  for(const [n,body] of rows){
    const path=Buffer.from(n),packed=deflateRawSync(body),entry=Buffer.alloc(30),central=Buffer.alloc(46);
    entry.writeUInt32LE(0x04034b50);
    entry.writeUInt16LE(20,4);
    entry.writeUInt16LE(8,8);entry.writeUInt16LE(33,12);
    entry.writeUInt32LE(crc32(body),14);
    entry.writeUInt32LE(packed.length,18);
    entry.writeUInt32LE(body.length,22);
    entry.writeUInt16LE(path.length,26);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(788,4);
    entry.copy(central,6,4);
    central.writeUInt16LE(0x81a4,40);
    central.writeUInt32LE(offset,42);
    locals.push(entry,path,packed);dir.push(central,path);
    offset+=entry.length+path.length+packed.length;
  }
  const end=Buffer.alloc(22),d=Buffer.concat(dir);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(rows.length,8);end.writeUInt16LE(rows.length,10);
  end.writeUInt32LE(d.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,d,end]);
}
export function bindCatalog(row,bytes,rev,manifest,assets,config={}){
  const base='entries/bio/tools/'+row.name+'/'+row.version_id+'/rev-'+rev+'/';
  const iface=descriptor(bytes);
  const review=json({app:row.name,version_id:row.version_id,repository:row.repository_url,command:row.command.name,
    source:{commit:row.source.commit},description_revision:rev,interface:iface,verification:{fixture:true},limitations:[],attribution:[],...config.review});
  const zip=archive(config.files??[['interface.cwl',bytes],['review.json',review]]);
  const path=base+'interface.zip';
  const record={...JSON.parse(review),interface:descriptor(bytes,base+'interface.cwl'),
    review:descriptor(review,base+'review.json'),archive:descriptor(zip,path)};
  delete record.limitations;delete record.verification;delete record.attribution;
  manifest.entries.push(record);
  assets.set(path,zip);
  return row.interface={source:'catalog',revision:rev,...record.archive,
    members:{'interface.cwl':iface,'review.json':descriptor(review)}};
}

export function mock(packages,ref='a'.repeat(40),config={}){
  const assets=new Map(),rows={},urls=[];
  const catalogRef=config.catalog??'f'.repeat(40);
  const manifest={schema_version:2,profile:'help-v1',entries:[]};
  for(const [app,v,withGuide=false,doc='Fixture',rev=1] of packages){
    const repository='https://github.com/taffish/'+app,command='taf-'+app;
    const commit=createHash('sha1').update(JSON.stringify([app,v,doc])).digest('hex');
    const pkg=rows[app]??={name:app,command:{name:command},repository_url:repository,versions:{}};
    pkg.latest=v;
    const row=pkg.versions[v]={name:app,kind:'tool',version_id:v,command:pkg.command,repository_url:repository,
      published_at:'2026-12-13T00:00:00Z',source:{repository:'taffish/'+app,commit},meta:{categories:['misc'],summary:doc}};
    const bytes=json({...description,doc,'taffish:app':{appName:app,version:v,command,repository},
      'taffish:revision':rev,baseCommand:[command,'--version'],...config.doc});
    if(withGuide==='catalog'){
      bindCatalog(row,bytes,rev,manifest,assets,config);
    }else if(withGuide){
      row.interface={source:'bundled',revision:rev,...descriptor(bytes,'docs/interface.cwl')};
      assets.set(commit,bytes);
    }else row.interface=null;
  }
  const index={schema_version:'taffish.index/v1',organization:'taffish',generated_at:ref,packages:rows,
    counts:{packages:Object.keys(rows).length,versions:packages.length},
    interface_source:{schema_version:2,profile:'help-v1',repository:'https://github.com/taffish/interface-catalog',
      ref:'refs/heads/main',version:null,commit:catalogRef,committed_at:'2026-12-21T00:00:00Z',
      manifest:descriptor(json(manifest),'catalog.json')}};
  const fetcher=async url=>{
    urls.push(url);
    if(url.endsWith('/git/ref/heads/main'))return new Response(json({ref:'refs/heads/main',object:{type:'commit',sha:ref}}));
    if(url.endsWith('/'+ref+'/index/index.json'))return new Response(json(index));
    const base='https://raw.githubusercontent.com/taffish/interface-catalog/'+catalogRef+'/';
    if(url.startsWith(base)){
      const path=url.slice(base.length);
      if(path==='catalog.json')return new Response(json(manifest));
      if(assets.has(path))return new Response(assets.get(path));
    }
    const id=url.match(/\/([a-f0-9]{40})\/docs\/interface\.cwl$/)?.[1];
    if(id&&assets.has(id))return new Response(assets.get(id));
    throw Error('Unexpected fetch '+url);
  };
  return {index,assets,manifest,urls,fetcher,run:options=>collect({fetcher,...options})};
}
export const source=(...args)=>mock(...args).run();
