// The canonical English page is regular HTML. Localized copies and duplicate
// builder lists use compressed, integrity-checked deltas against that page.
(() => {
  const cache = new Map();
  const digest = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))), x=>x.toString(16).padStart(2,'0')).join('');
  const decode = async (doc, location) => {
    const node = doc.getElementById('lens-copy');
    if(!node) return doc;
    const u = new URL(node.dataset.from,location);
    if(u.origin!==window.location.origin)throw Error('Unexpected origin');
    let base=cache.get(u.href);
    if(!base){
      const r=await fetch(u,{mode:'same-origin',redirect:'error'});
      if(!r.ok)throw Error('Missing source');
      base=await r.text();
      if(cache.size>=4)cache.delete(cache.keys().next().value);
      cache.set(u.href,base);
    }
    const bytes=Uint8Array.from(atob(node.textContent.trim()),ch=>ch.charCodeAt(0));
    const steps=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    const html=steps.map(x=>typeof x==='string'?x:base.slice(x[0],x[1])).join('');
    if(await digest(html)!==node.dataset.sum)throw Error('Version mismatch; refresh');
    return html;
  };
  window.lensPage=async r=>{
    const html=await r.text();
    if(!html.includes('id="lens-copy"'))return html;
    return decode(new DOMParser().parseFromString(html,'text/html'),r.url);
  };
  const node=document.getElementById('lens-copy');
  if(node)decode(document,location.href).then(html=>{
    // Recreate the same static document, with its normal ordered/deferred scripts.
    document.open();
    document.write(html);
    document.close();
  }).catch(()=>{
    document.getElementById('lens-fallback').hidden=false;
  });
})();
