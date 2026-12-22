import {esc} from '../v1/shared.mjs';

// The list, canonical page and interactive version share the same links.
export function reportLinks(v,t,listing=false){
  if(v.kind!=='flow'||!v.example_reports?.length)return '';
  const reports=v.example_reports;
  const group=t('示例报告','Example reports');
  const badge=listing?'<code>'+esc(v.version)+'</code>':'';
  const compiled=reports[0].role==='compiler';
  const note=compiled?t('本版汇编','Compiled by this release'):'';
  const single=reports.filter(r=>r.kind==='main').length===1;
  const links=reports.map(r=>{
    if(!/^https:\/\/taffish\.github\.io\/(?:[\w-]+\/)+[\w.-]+\.html$/.test(r.url))throw Error('Invalid public report');
    const name=esc(t(r.zh,r.en));
    const label=r.kind==='main'&&single?t('查看示例报告','View example report'):name;
    const size=r.bytes>=10*1024**2?' <small>'+Math.round(r.bytes/1024**2)+' MiB</small>':'';
    return '<a data-example-report="'+esc(r.kind)+'" href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer"'+
      ' title="'+name+'" aria-label="'+label+' · '+esc(v.app+' '+v.version)+' · '+t('新标签页打开','opens in a new tab')+'">'+
      label+size+' <span aria-hidden="true">↗</span></a>';
  }).join('');
  return '<div class="flow-examples" role="group" aria-label="'+group+' · '+esc(v.app+' '+v.version)+'">'+
    links+(badge||note?'<span class="flow-example-info">'+badge+(badge&&note?' · ':'')+note+'</span>':'')+'</div>';
}
