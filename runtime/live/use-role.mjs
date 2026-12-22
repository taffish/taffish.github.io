// "query" can be the primary job of a program. Separate only reference
// lookups supported by the scenario itself or the fixed command words.
export function reference(s,p={}){
  if(!['query','navigation'].includes(s.kind))return '';
  const words=[].concat(p.baseCommand??[]).slice(1),last=words.at(-1);
  if(['--help','--helphelp','-help','-h','help'].includes(last))return 'help';
  if(['--version','-version','version'].includes(last))return 'version';
  const title=String(s.label||'').trim().toLowerCase();
  const key=String(s.key||'').replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase().split(/[-_]/);
  if(key.includes('help')||/\b(?:help|syntax|manual|command list|option groups|package notes|package guide|parser overview)\b/.test(title)||
     /\b(?:list|browse|show) (?:[\w-]+ ){0,3}(?:commands|subcommands)\b/.test(title)||
     /^(?:read|show|print|display|inspect|view) (?:[\w.-]+ ){0,4}(?:usage|options)$/.test(title)&&
       !/\b(?:memory|resource|disk|cpu|space|codon|storage) usage\b/.test(title))return 'help';
  if(/\b(?:versions?$|version (?:number|string|banner|information|and build|for |after |subcommand|command)|version and repository)\b/.test(title)&&
      !/\b(?:schema|data|file|record|database|format|dataset) versions?\b/.test(title)||
      key.at(-1)==='version'&&!key.some(k=>['data','dataset','schema','database','record','format'].includes(k)))return 'version';
  return '';
}

// Conservative presentation hint only. A warning about a different parameter
// combination is not a diagnosis of this one. Keep every row in the full list.
export function diagnostic(s){
  return /^(?:known|expected)\b.*\b(?:failure|error|issue|bug)\b|^(?:check|observe|inspect|reproduce|demonstrate|trigger|verify|test)\b.*\b(?:fails?|failed|failure)\b/i.test(s.label??'')||
    [s.doc,...(s.examples??[]).map(x=>x.doc)].some(d=>/^\s*(?:diagnostic only|known failure|for diagnostics only)\b/i.test(d??''));
}
