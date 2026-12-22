// Use only the exact pins or the explicit defaults of this Index.
// An ambiguous edge or cycle makes the whole optional copy action unavailable.
export function addInstallation(apps,versions,index){
  const byName=new Map(),byCommand=new Map();
  for(const v of versions){
    byName.set(v.app+'/'+v.version,v);
    const k=v.command+'/'+v.version;
    byCommand.set(k,byCommand.has(k)?null:v);
  }
  function target(name,ver){
    const alias=apps.has(name)?null:index.commands?.[name];
    const pinned=!['','*','latest'].includes(String(ver??'').toLowerCase());
    if(!pinned)ver=alias?.version??index.packages[name]?.latest;
    const k=name+'/'+ver;
    const row=apps.has(name)?byName.get(k):byCommand.get(k);
    return row&&(!alias||pinned||row.app===alias.package)?row:null;
  }
  for(const v of versions){
    if(!v.dependencies.length)continue;
    const visiting=new Set(),done=new Set(),lines=[];
    const visit=node=>{
      if(!node||visiting.has(node))return false;
      if(done.has(node))return true;
      visiting.add(node);
      for(const [name,pin] of Object.entries(node.raw.dependencies??{})){
        const values=Array.isArray(pin)&&pin.length?pin:[pin];
        for(const ver of values){
          const dst=target(name,ver);
          if(!visit(dst))return false;
          if(node===v&&values.length===1)(v.dep??=Object.create(null))[name]={kind:dst.kind,url:dst.url};
        }
      }
      visiting.delete(node);done.add(node);lines.push('taf install '+node.app+' '+node.version);
      return true;
    };
    v.installChain=visit(v)?lines:null;
  }
}
