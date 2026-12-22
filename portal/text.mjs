export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#x27;");

// A translation belongs to a text revision, never to another release.
export function localized(obj,lang,key='label'){
  const v=obj?.[key],en=Array.isArray(v)?v.join(''):typeof v==='string'?v:'';
  const rev=obj?.['taffish:textRevision'];
  if(lang==='zh'&&en.trim()&&Number.isInteger(rev)&&rev>0)for(const tag of ['zh-CN','zh-Hans']){
    const alt=obj?.['taffish:i18n']?.[tag];
    if(alt?.sourceRevision===rev&&Object.keys(alt).every(k=>['sourceRevision','doc','label'].includes(k))&&typeof alt[key]==='string'&&alt[key].trim())return alt[key];
  }
  return en;
}
