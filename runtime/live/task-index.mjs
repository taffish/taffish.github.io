// Positive task evidence belongs to one release, process and scenario. We do
// not use the names of applications, incidental dependencies or sibling uses.
import {reference,diagnostic} from './use-role.mjs';
import {evidenceFor,positive} from './task-evidence.mjs';
import * as dictionary from '../intent.js';
export const intent=dictionary.default??globalThis.HubIntent;
const {subjects,words}=intent;
const boundary=s=>s.replace(/[.*+?^${}()[\]\\]/g,'\\$&').replace(/[ -]/g,'[ -]');
const term=key=>new RegExp('\\b(?:'+words[key].split('|').filter(w=>/^[a-z]/.test(w)).map(boundary).join('|')+')\\b','i');
const terms=Object.fromEntries(Object.keys(words).map(k=>[k,term(k)]));
const format=intent.formats.join('|');
const formatNames=new RegExp('\\b(?:'+format+')\\b','g');
const formatsIn=text=>Array.from(new Set(text.toLowerCase().replace(/fasta\/q\b/g,'fasta fastq').match(formatNames)||[]));
const arrow=new RegExp('\\b('+format+')\\s*(?:(?:files?|records?)\\s+)?(?:-?to-?|into|→|->|转换为)\\s*(?:an?\\s+)?('+format+')\\b','i');
const topicTags=text=>[...subjects].filter(k=>terms[k].test(text));
const lengthTerms=/\b(?:read[ _-]?len(?:gths?)?|sequence length|(?:avg|min|max|mean|sum)_len|lengths?)\b/i;
const counts=/\b(?:num_seqs|total reads|read counts?|number of (?:sequences|reads|records)|count (?:reads|sequences|records))\b/i;
const negative=/\b(?:without|instead of|excluding|disable|skip|not|no)\b.*$/i;
const compact=v=>String(v||'').normalize('NFKC').trim().toLowerCase();
const first=v=>compact(v).split(/[.!?\n]/,1)[0];
function signals(){
  const scores=new Map();
  return {scores,mark(key,n){scores.set(key,Math.max(scores.get(key)||0,n))}};
}

const get=(m,k,make)=>{if(!m.has(k))m.set(k,make());return m.get(k)};
export function titleAndNames(i){
  const cli=i['taffish:cli']??{}, b=i.inputBinding??{}, choices=i['taffish:choices']??[];
  const visible=[cli.long,cli.short,...(cli.aliases??[])].filter(x=>x&&x!=='-'&&x!=='--');
  const primary=visible[0]??(!['-','--'].includes(b.prefix)&&b.prefix||i.id);
  const names=[...visible,i.id,primary];
  const variants=choices.flatMap(c=>[c.symbol,...(c.aliases??[])]);
  // Bare binding prefixes are not CLI aliases. Only emit joined forms
  // for literal symbols with an explicitly joined binding.
  if(b.separate===false&&b.prefix)names.push(...choices.map(c=>b.prefix+c.symbol));
  const title=(b.separate===false&&['-','--'].includes(b.prefix)&&choices.length)?
    choices.slice(0,3).map(c=>b.prefix+c.symbol).join(' / ')+(choices.length>3?' …':''):primary;
  return {title:title+(i.label&&![i.id,title].includes(i.label)?' · '+i.label:''),names:[...new Set(names)],variants};
}

// Match the existing task directory's discovery vocabulary; this is not
// evidence of the validity of a particular file or invocation.
const formats=/(?<![A-Za-z0-9])(BAM|BED|BEDGRAPH|BEDPE|BIGWIG|CRAM|CSV|FASTA|FASTQ|GAF|GFF|GFF3|GTF|HDF5|HTML|JSON|MAF|MGF|MSA|NEWICK|PDB|PDF|SAM|SDF|SVG|TSV|VCF|WIG|XML|YAML)(?![A-Za-z0-9])/gi;
export const facets=[
  ['statistics','统计与汇总','Statistics and summaries',/\b(?:stats?|statistics|statistical|summar\w+)\b|^(?:count|counting)\b/i,['stats','summary','summarize','统计','汇总']],
  ['filter','筛选与提取','Filtering and extraction',/\b(?:filter\w*|extract\w*)\b/i,['filtering','extraction','extract','筛选','过滤','提取']],
  ['convert','格式转换','Format conversion',/\b(?:convert\w*|conversion)\b/i,['conversion','转换','格式转换']],
  ['check','检查与质控','Checks and quality control',/\b(?:quality|qc|check\w*|validat\w*)\b/i,['qc','quality','validation','检查','质控']]
];

// Shared lexical hints for portal search and no-script readers. Never infer
// a supported input type, output route or a valid invocation from a match.
export function taskHints(p,s){
  const streams=p['taffish:streams']??{};
  const form=p['taffish:form']??{};
  const selected=(form.results??[]).filter(r=>s.results?.includes(r.key));
  const refs=new Set((s.inputs??[]).map(r=>r.input));
  // A text hit locates the mention, not the direction in which a format is supported.
  const matches=new Map();
  const mark=(location,...values)=>{
    for(const fmt of values.join(' ').toLowerCase().match(formats)??[])
      get(matches,fmt,()=>new Set()).add(location);
  };
  mark('use',s.label,s.doc,s.context?.doc);
  for(const r of selected)mark('result',r.doc);
  const io=new Set();
  if(s.context?.stdin==='required'||s.context?.stdin==='optional'||p.stdin){
    mark('stdin',streams.stdin?.formatHint);
    io.add('stdin');
  }
  for(const i of p.inputs??[])if(refs.has(i.id))mark('parameter',i.label);
  for(const r of selected){
    mark('result',streams[r.kind]?.formatHint);
    if(r.kind)io.add(r.kind);
  }
  const mentions=[...matches.keys()];
  const matched=facets.filter(f=>f[3].test(s.label||s.key));
  return {formats:mentions,actions:matched.map(f=>f[0]),results:[...new Set(selected.map(r=>r.kind).filter(Boolean))],
    mentions:Object.fromEntries([...matches].map(([fmt,fields])=>[fmt,[...fields]])),
    redirected:!!p.stdin,conditional:selected.some(r=>r.when!=null),
    // Entry effects remain independent of use-specific result keys.
    risks:[...new Set((form.effects??[]).map(e=>e.kind).filter(Boolean))],
    riskCoverage:p['taffish:coverage']?.effects,
    references:Array.isArray(s.evidence)?s.evidence.length:0,
    stdin:s.context?.stdin||'?',scope:s.inputScope||'',terms:[...mentions,...io,...matched.flatMap(f=>[f[0],...f[4]])]};
}
function rows(scores,formats,attrs,from='',to=''){
  return [...scores].map(([key,n])=>[key,n,formats,from,to,[...new Set(attrs)]]);
}
// Directory metadata can orient a reader even without an interface. It can
// never supply an action or a missing format to a particular usage.
const wordsOf=v=>[...(v.keywords||[]),...(v.categories||[])].join(' ').toLowerCase().replace(/[-_]/g,' ');
export function overview(v){
  const title=positive(v.summary).join(' ').replace(/[_-]/g,' ');
  const tags=wordsOf(v),notes=tags+' '+title,keys=(v.keywords||[]).join(' ').replace(/[-_]/g,' ');
  const {scores,mark}=signals();
  const attrs=topicTags(notes),types=formatsIn(notes);
  const raw=types.some(f=>['fastq','fasta'].includes(f));
  const toolkit=raw&&/\b(?:toolkit|utilities|tools|toolbox)\b/.test(title)&&
    /\b(?:sequence\w*|fasta|fastq)\b/.test(title)&&/\b(?:processing|manipulation|manipulate|manipulating)\b/.test(title);
  const qp=terms.qc.test(title+' '+keys);
  const plots=/\b(?:plots?|plotting|visualization)\b/.test(title+' '+keys);
  if(terms.sequence.test(notes)||raw)attrs.push('sequence');
  for(const k of topicTags(notes)){
    const core=terms[k].test(title);
    const own=terms[k].test(keys);
    mark(k,(core?34:12)+(own?10:0)+(core&&/\b(?:contact matrix|gene expression|expression analysis|transcript quantification)\b/.test(notes)?9:0));
  }
  const assembly=/\b(?:genom(?:e|ic)|metagenom\w*|long reads?|contigs?)\b/.test(notes)&&
    !/\b(?:transcriptome|rna seq|transcripts?)\b/.test(title);
  if(assembly&&/\b(?:assembler|assemble(?:s|d)?|de novo assembly|genome assembly)\b/.test(title)&&
    !/\b(?:quality|errors?|evaluation|statistics|evaluate|assess\w*|completeness)\b/.test(title))
    mark('assembly',/\b(?:assembler|de novo)\b/.test(title)?47:25);
  for(const k of ['qc','stats','sort','merge','dedup','distribution','extract','trim','align','differential','index','quantify','enrichment','annotate','call'])
    if(terms[k].test(notes))mark(k,terms[k].test(title)?30:terms[k].test(keys)?20:12);
  if(qp&&/\b(?:read quality control|quality control of reads|fastq (?:qc|quality control)|read qc)\b/.test(title))
    mark('qc',/\b(?:assembly|quantification)\b/.test(title)?30:50);
  if(qp&&terms.report.test(notes)){
    mark('report',22);
    if(/\b(aggregate|aggregation|summari[sz]e|combine|across|multi tool)\b/.test(notes))attrs.push('aggregate');
  }
  const readStats=/\b(?:reads?|fastq|fasta|sequences?) (?:file |length )?(?:counts?|statistics|summaries)\b|\b(?:counts?|statistics) (?:for|of) (?:reads?|sequences?|fastq|fasta)\b/.test(title);
  if(raw&&!readStats&&!terms.stats.test(keys)&&!toolkit)scores.delete('stats');
  const readReport=raw&&/\b(?:fastq qc|read quality control|quality check sequencing reads)\b/.test(title)&&
    /\b(?:reports?|reporting|assessment)\b/.test(title);
  if(readReport&&!scores.has('stats')){attrs.push('lead:summary');mark('stats',10)}
  const perRecord=/\bper (?:read|record|sequence) (?:summaries|counts?|statistics)\b/.test(title);
  if(readStats&&!perRecord||raw&&(readReport||terms.stats.test(keys)||toolkit&&!/\b(?:graphs?|assemblies)\b/.test(title)))attrs.push('seqstats');
  if(terms.count.test(notes)&&!/\b(?:k mer|kmer|gene counts?|word count)\b/.test(notes))attrs.push('count');
  if(lengthTerms.test(notes))attrs.push('length');
  if((raw||/\b(?:sequences?|reads?)\b/.test(notes))&&/\b(?:deduplication|deduplicate|redundancy|dereplication)\b/.test(notes)){
    attrs.push('bysequence');mark('dedup',19);
  }
  if(toolkit||/\b(?:extract\w* (?:sub)?sequences?|subseq(?:uences?)?|sequence extraction)\b/.test(notes)){
    attrs.push('extractseq');
    mark('extract',/extract\w* sequences/.test(title)?40:21);
  }
  const direction=/\b(?:convert\w*|conversion|export\w*|transform\w*)\b/.test(title)&&title.match(arrow);
  if(direction)mark('convert',45);
  else if(/\b(?:converts?|converting|conversions?|converter)\b/.test(notes)&&
     !/\b(?:convert\w*|export\w*) [\w ]{0,48}\bto (?:fastq|fasta)\b/.test(title))mark('convert',toolkit?41:18);
  // Adjacent App leads only. These tokens never create a use or supply a
  // missing field to one. A filter or option cannot upgrade their status.
  if(raw&&/\b(?:read length|sequence length|readlen)\b/.test(notes))attrs.push('readlength');
  if(raw&&(plots||qp&&/\b(?:reports?|assessment)\b/.test(title))){
    if(!scores.has('distribution'))attrs.push(plots?'lead:plots':'lead:qc');
    mark('distribution',plots?15:9);
    attrs.push('length','readlength');
  }
  if(toolkit&&!scores.has('merge')){attrs.push('lead:toolkit');mark('merge',types.includes('fastq')?9:8)}
  return rows(scores,types,attrs).map(row=>{
    if(row[0]==='convert'&&direction){row[3]=direction[1];row[4]=direction[2]}
    // Do not export hints for a nearby task into a different subject.
    row[5]=row[5].filter(a=>!a.startsWith('lead:')||(a==='lead:toolkit'?row[0]==='merge':a==='lead:summary'?row[0]==='stats':row[0]==='distribution'));
    if(row[0]!=='distribution'&&!lengthTerms.test(notes))row[5]=row[5].filter(a=>a!=='length');
    return row;
  });
}

export function project(p,s,hints,edition={}){
  const title=compact(s.label||s.key),desc=first(s.doc);
  const ref=reference(s,p);
  if(ref)return [[ref,100,[],'','',[]]];
  if(s.kind!=='query'&&/\b(?:help|version|syntax|show usage|list available|preview .*command)\b/.test(title))return [];
  if(diagnostic(s))return [];
  const local=evidenceFor(p,s);
  const purpose=first(p.label||p.doc);
  const head=title.replace(negative,'');
  const name=p.id.slice(1).toLowerCase();
  const context=purpose.replace(negative,'');
  const text=[head,desc.replace(negative,''),context].join(' ');
  const evidence=[head,...local.body,context].join(' ');
  const descriptions=[evidence,first(p.doc).replace(negative,''),local.result].join(' ');
  const results=local.result;
  const {mark,scores}=signals(),attrs=topicTags(text);
  const atFile=s.context?.stdin==='unused';
  const inputMention=formatsIn(text+' '+local.source);
  const types=[...new Set([...inputMention,...hints.formats.filter(f=>hints.mentions[f].includes('stdin'))])];
  if(s.kind==='query'||s.kind==='navigation'){
    // A lookup is not a compute task. Keep object queries discoverable.
    if(s.kind==='query')mark('lookup',105);
    return rows(scores,types,attrs);
  }
  const raw=types.some(x=>x==='fasta'||x==='fastq');
  if(raw||/\b(?:reads|sequences?|subsequences?)\b/.test(text))attrs.push('sequence');
  if(s.context?.stdin==='required'&&!p.stdin)attrs.push('stream');
  if(/\b(?:supply|provide|requires?) (?:at least |one or more |an? )?(?:one )?(?:input )?director(?:y|ies)\b/.test(evidence))attrs.push('directory');
  if(atFile)attrs.push('file');
  // Subject navigation requires evidence on this task, not software identity.
  const topical=new Set(topicTags(text));
  if(/\b(?:estimate transcript abundance|quantify transcripts|transcript quantification|transcript estimates)\b/.test(text+' '+local.role)&&
      /\b(?:quantif\w*|estimat\w*|transcript abundance)\b/.test(text))topical.add('rnaseq');
  if(/\b(?:cell barcodes?|single cells?|cell by gene|gene by cell|cell count matrix)\b/.test(text+' '+local.role)&&
      /\b(?:cell|scrna|snrna)\b/.test(wordsOf(edition)))topical.add('singlecell');
  for(const k of topical){
    attrs.push(k);
    mark(k,terms[k].test(head)?128:terms[k].test(context)?108:85);
  }
  const summary=terms.stats.test(head)||/\b(?:stats|statistics|summary)\b/.test(local.command)&&/\b(?:counts?|lengths?|statistics|summarize)\b/.test(text);
  if(summary||/^(?:count|counting)\b/.test(head)){
    const counted=counts.test(descriptions)||/^count (?:all )?(?:\w+ )?(?:reads|records|sequences)\b/.test(head);
    const length=lengthTerms.test(descriptions);
    const seqStats=!/\b(?:annotations?|introns?|alignments?|insert sizes?|variants?|reads mapped|assembl(?:ies|y)|repeats?|motifs?)\b/.test(head+' '+context)&&
      (raw&&/\b(?:counts?|lengths?|fastq|fasta|reads|sequences?|files?|records?)\b/.test(head+' '+context)||
      /\b(?:sequence statistics|statistics of sequences|read lengths?|sequence lengths?)\b/.test(text));
    if(seqStats)attrs.push('seqstats');
    const byFile=/\b(?:per[ -]file|one row per file|from files|each file)\b/.test(text);
    // Counts at cutoffs are a statistic, not the size of the original input.
    const subset=/\b(?:cutoffs?|thresholds?|qualifying|passing|filtered|selected|matching|only mapped)\b/.test(head);
    mark('stats',subset?81:seqStats&&counted&&length?byFile?210:188:seqStats?152:summary?109:78);
    if(subset)attrs.push('subset');
    if(counted&&!subset)attrs.push('count');
    if(length&&!subset)attrs.push('length');
  }
  const histogram=[head,...local.body,context,local.role,results,local.example,local.command]
    .filter(t=>terms.distribution.test(t)&&!/\b(?:import|stored|input|provided|word|k[ -]?mer) (?:\w+ ){0,2}(?:histogram|distribution)\b/.test(t));
  if(histogram.length){
    mark('distribution',terms.distribution.test(head)?143:terms.distribution.test(local.role+' '+context)?124:98);
    const metrics=histogram.join(' ')+' '+head+' '+local.option;
    if(lengthTerms.test(metrics)&&!histogram.some(t=>/\b(?:quality|gc|depth|coverage|insert|fragment)(?: \w+){0,2} (?:histogram|distribution)\b/.test(t))){
      attrs.push('length');
      if(raw||/\b(?:read|sequence) lengths?\b|\bread[ _-]?len\b/.test(metrics))attrs.push('readlength');
    }
  }
  if(/^(?:sort(?:ing)?\b|run sort\b|\w+ sort(?:ing)?$)|\b(?:coordinate|name)[ -]sort\b/.test(head)||name==='sort'&&!/\b(?:merge|index|check|test)\b/.test(head))
    mark('sort',(name==='sort'||/^sort (?:alignments|records|bam|reads)\b/.test(head)?144:111)+(/\bcoordinate\b/.test(head)?12:0));
  if(scores.has('sort')){
    if(/\b(?:coordinates?|position)(?:s)?\b/.test(head))attrs.push('coordinate');
    if(/\b(?:by (?:read |query )?name|name[ -]sort|read name|queryname)\b/.test(head))attrs.push('byname');
  }
  const transfer=[head,...local.body,context,local.example].find(t=>!/\b(?:compare|aligned?|match|map|append|aligning|limit|restrict|prior|existing|already|similar)\b/.test(t)&&arrow.test(t));
  const direction=transfer?.match(arrow);
  const exporting=/^(?:export|write (?:as|to))\b/.test(head);
  const convert=/\b(?:convert|conversion|converting)\b/.test(head)||/^convert\b/.test(context)||
    exporting&&/\bconvert\b/.test(local.command);
  let from=direction?.[1],to=direction?.[2];
  if(direction||convert){
    // A destination (including one mentioned in an option or a result) is
    // not evidence that the same format can be supplied as input.
    const input=formatsIn(local.source),out=formatsIn(local.output+' '+local.role+' '+results.split(' ').slice(0,9).join(' '));
    const title=/\b(?:convert|export|transform|write|save)\b/.test(head)?head:context;
    const target=formatsIn(title.match(/^(?:export|write|save)\s+(.+)|\b(?:to|into|as) (.+)/)?.[0]||'');
    const origin=formatsIn(title.match(/^(?:convert|transform)\s+(.+?)(?:\s+(?:to|into)\b|$)|\bfrom (.+)/)?.[0]||'');
    to??=target.length===1?target[0]:out.length===1?out[0]:'';
    from??=origin.length===1?origin[0]:input.length===1&&input[0]!==to?input[0]:'';
    if(to===from&&!direction)to='';
    mark('convert',from&&to?(direction?153:136):110);
  }
  const extracts=/\b(?:extract\w*|retriev\w*|subseq(?:uences?)?|fetch)\b/;
  const seqObject=/\b(?:subsequences?|sequences?|substrings?|bases|fasta (?:records?|entries)|interval from each record)\b/;
  const named=extracts.test(local.command);
  const extraction=terms.extract.test(head)||/^extract\b/.test(context)||named&&
    (seqObject.test(head+' '+context+' '+local.command)||/\b(?:extract|retrieve)\b/.test(desc));
  if(extraction&&!/\b(?:statistics|count|summary) (?:of|on|for) extracted\b/.test(head)){
    const specific=seqObject.test(head+' '+context+' '+local.command)||/\bfasta (?:text|sequences?|records?)\b/.test(results);
    if(specific)attrs.push('extractseq');
    mark('extract',specific?(/^extract\b/.test(head)?156:named?147:128):102);
  }
  if(terms.filter.test(head))mark('filter',119);
  if(terms.dedup.test(head)||/\b(?:discard|remove) (?:duplicate|redundant)\b/.test(head)){
    const contents=/\b(?:duplicate sequences?|by (?:exact )?(?:sequence|bases)|sequence (?:content|identity)|identical (?:reads|sequences))\b/.test(text+' '+local.option)&&
      !/\b(?:by |using )(?:record |sequence |read )?(?:name|id|identifier)s?\b|\bannotation rows?\b/.test(text);
    if(contents)attrs.push('bysequence');
    mark('dedup',contents?154:108);
  }
  const fileMerge=[head,...local.body,context,local.example].some(t=>
    /^(?:use .+? to |this (?:step|command) )?(?:concatenate|merge|join|combine|append|stream|collect and concatenate)\b/.test(t)&&
    /\b(?:files?|directories|streams?|inputs?)\b/.test(t)&&
    (!/^stream\b/.test(t)||/\b(?:together|in order|single|one output)\b/.test(t)));
  if(fileMerge&&!/\b(?:overlap\w*|mates?|pair(?:ed)?[- ]end|ids?|paired reads|interleav\w*|by (?:read )?name)\b/.test(evidence))
    mark('merge',/^concatenate\b/.test(head)?149:terms.merge.test(head)?122:103);
  // A generic "check" can describe a precondition. Require a positive QC
  // result on this use before treating it as a quality check.
  const qcReport=/^(?:check|assess|evaluate)\b/.test(head+' '+context)||
    /^(?:check|assess|evaluate)\b/.test(context);
  const administrative=/\b(?:with|using|from) (?:supplied |existing )?(?:qc|quality) metrics\b/.test(head)||/^(?:extract|export|import|add|remove|list|inspect|copy|parse|view|read) (?:an? |the )?(?:attached )?(?:qc|quality[ -]control)\b/.test(head);
  const qc=!administrative&&(qcReport&&terms.qc.test(results)||terms.qc.test(head+' '+context)||
    /^check\b.*\b(?:fastq quality|raw reads|read quality|quality of)\b/.test(head+' '+context));
  const report=terms.report.test(text+' '+local.role)||
    /\b(?:(?:qc|quality control|html|combined|summary) reports?|reports? (?:html|pdf|directory)|(?:produce|write|open|generate|create)\w* (?:a |the )?(?:\w+ ){0,2}report)\b/.test(results.replaceAll('_',' '));
  const aggregate=/\b(?:aggregate|combined|consolidated|multi[- ]sample|across (?:all|multiple) samples)\b/i.test(evidence+' '+results);
  // A dedicated report builder can accept individual reports as inputs.
  // Require positive signals in this use, not just a tag on the application.
  const reportInput=(s.inputs||[]).some(r=>/^reports?$/.test(r.input));
  const reportBuilder=reportInput&&terms.report.test(context)&&/^(?:build|create|generate)\b/.test(context)&&
    terms.qc.test((edition.keywords||[]).join(' '))&&/\b(?:aggregate|combine|across)\b/i.test(edition.summary||'');
  if(reportBuilder&&!/\b(?:no[- ]report|without|disable|skip)\b/.test(title)&&!/\bno[- ]report\b/.test(desc)){
    mark('report',/^(?:scan|read|collect)\b/.test(head)?157:126);
    attrs.push('aggregate');
  }
  if(qc&&!/\b(?:skip|disable)\b.*(?:qc|quality)/.test(title)){
    const primary=/^check\b.*(?:raw reads|quality)/.test(head);
    mark('qc',primary?162:/^(?:calculate|run|perform|assess|evaluate|check)\b/.test(context)?141:terms.qc.test(head)?125:103);
    if(report&&!/\b(?:no[- ]report|without (?:a )?report)\b/.test(title)){
      mark('report',aggregate?134:105);
      if(aggregate){
        attrs.push('aggregate');
        if(!reportInput&&/\b(?:aggregate|combine) (?:their |sample )?metrics\b/.test(evidence))attrs.push('metrics');
      }
    }
  }
  for(const k of ['assembly','align','differential','trim','index','call','quantify','annotate','enrichment']){
    const firstAction=terms[k].test(head.split(/\b(?:from|with|against|using|for|after|before|by)\b/)[0]);
    const main=terms[k].test(context.split(/\b(?:from|with|against|using|for|after|before|by)\b/)[0]);
    if(!firstAction&&!main)continue;
    if(k==='align'&&/\b(?:maps|spectra|retention times?)\b/.test(head+' '+context)&&!raw)continue;
    if(k==='align'&&!/^(?:align\b|map\b|perform (?:\w+ )?alignment\b)|\b(?:sequence alignment|align reads)\b/.test(head+' '+context)&&!/^align\b/.test(context))continue;
    if(k==='assembly'&&(!/^(?:assemble|build .*assembly|run .*assembly|(?:de novo )?genome assembly)\b/.test(head)&&!/^assemble\b/.test(context)||
       !/\b(?:genome|genomic|long[- ]reads?|hifi|contigs?|de novo)\b/.test(text)||/\b(?:transcripts?|transcriptome|rna[- ]seq|sv regions)\b/.test(text)))continue;
    if(k==='index'&&!/^(?:index|build|create|make|generate|rebuild|write)\b/.test(head))continue;
    if(k==='assembly'&&/\b(?:long[- ]reads?|hifi|genome assembly|assemble a genome)\b/.test(text))mark(k,/^assemble\b/.test(head)?155:112);
    else mark(k,firstAction?126:94);
  }
  if(/^assemble\b/.test(context)&&/\bshort reads\b/.test(context)&&/\b(?:metagenome|genome)\b/.test(wordsOf(edition))&&
     /\bcontigs?\b/.test(results)&&!/\btranscript(?:s|ome)?\b/.test(text))mark('assembly',125);
  const bonus=(atFile?6:0)+(/\b(?:single|one) (?:direct |sample|file)/.test(title)?3:0);
  for(const [k,n] of scores)scores.set(k,n+bonus);
  const facts=rows(scores,types,attrs);
  for(const row of facts)if(row[0]==='convert'){
    row[2]=[...new Set([...types,from,to].filter(Boolean))];
    if(from&&to){row[3]=from;row[4]=to}
    else if(from)row[5].push('from:'+from);
  }
  return facts;
}
