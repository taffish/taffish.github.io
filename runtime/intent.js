// Only task concepts and file formats. No application IDs, per-tool weights or query table.
// Shared by every portal entry point and the per-version reader.
(function(root,create){
  const api=create();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.HubIntent=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const words={
    stats:'统计|统计信息|汇总|概览|统计量|概括统计|统计一下|基本统计|基本信息统计|stats|statistics|statistical summary|summarize|summarise|summary|summaries',
    count:'数量|计数|数目|条数|有多少|多少|数|count|counts|counting|how many|number of',
    length:'长度|序列长度|读长|length|lengths|read length|sequence length|read lengths|sequence lengths|readlen',
    distribution:'分布|直方图|频数分布|分布图|频数表|distribution|distributions|histogram|histograms|frequency distribution|frequency table',
    qc:'质控|质量控制|质量检查|质量评估|质量检测|质量分析|质量评测|质量报告检查|品质控制|质量评定|质检|检查质量|评估质量|qc|quality control|quality check|quality checks|quality assessment|quality evaluation|quality metrics|check quality|assess quality',
    report:'报告|报表|reports|report|reporting',
    aggregate:'整合|汇集|聚合|aggregate|combine',
    convert:'转换|格式转换|转格式|转为|转换为|转成|转|转化为|转换成|convert|converting|conversion|format conversion|to|into|→|->',
    sort:'排序|sort|sorting',
    coordinate:'按坐标|坐标|按位置|按基因组坐标|coordinate|coordinates|position|by position|by coordinate',
    byname:'按名称|按名字|按读段名称|按读段名|by name|by read name|name-based',
    lookup:'查询|检索|查找|查找记录|lookup|look up|search|query',
    help:'帮助|查看帮助|使用说明|命令帮助|help|manual',
    version:'版本|查看版本|版本号|version',
    extract:'提取|抽取|截取|提取出|抽出|提取指定|extract|extracting|extraction|retrieve|retrieval|subsequence extraction',
    filter:'过滤|筛选|过滤掉|filter|filtering',
    dedup:'去重|去重复|去除重复|删除重复|移除重复|移除冗余|去掉重复|去除冗余|消除重复|deduplicate|deduplication|dedup|remove duplicates|remove duplicate|remove duplicate sequences|remove duplicate reads|drop duplicates|discard duplicates|remove redundancy',
    merge:'合并|拼接文件|串接|拼接|连接|合成一个文件|汇合|串联|merge|merging|concatenate|concatenation|concatenating|concat|join|combine files|concatenate files',
    align:'比对|序列比对|对齐|align|aligning|alignment|alignments|mapping|map reads',
    assembly:'组装|组装基因组|基因组组装|拼装|assemble|assembling|assembly|genome assembly|de novo assembly|genome assembler',
    differential:'差异表达|差异分析|差异基因|differential expression|differential gene expression',
    index:'建索引|建立索引|构建索引|索引|index|indexing|build index',
    trim:'去接头|去除接头|剪切接头|修剪|trim|trimming|adapter trimming|remove adapters',
    quantify:'表达定量|定量|表达量|quantify|quantification',
    call:'变异检测|变异识别|变异调用|variant calling|call variants',
    annotate:'注释|annotation|annotate',
    enrichment:'富集|富集分析|enrichment',
    rnaseq:'转录组|转录组测序|rna seq|rna-seq|rnaseq|transcriptome|transcriptomics|rna sequencing',
    singlecell:'单细胞|单细胞测序|single cell|single-cell|scrna-seq|scrnaseq|snrna-seq|single cell rna-seq|single-cell rna-seq',
    hic:'三维基因组|染色质互作|染色体互作|三维基因组学|hi c|hi-c|hic|3d genome|3d genomics',
    genome:'基因组|genome|genomic|genomics',
    sequence:'序列|读段|序列条|碱基序列|读序列|read|reads|sequence|sequences|record|records',
    file:'文件|档案|file|files',
    skip:'我想要|我想|我需要|我想知道|能不能|怎么做|怎么|怎样|请问|如何|帮我|请|一下|绘制|画出|查看|显示|里有|中的|的|有|条|里|中|做|对|进行|分析|数据|信息|格式|一个|个|把|将|用|和|draw|plot|display|show|calculate|compute|summarizing|how do i|how can i|how to|i want to|show me|please|the|a|an|of|for|in|from|data|format|analysis|on|with|is|are|there'
  };
  const formats='bam bed bedgraph bedpe bigwig cram csv fasta fastq gaf gff gff3 gtf hdf5 html json maf mgf msa newick pdb pdf sam sdf svg tsv vcf wig xml yaml'.split(' ');
  const aliases={fq:'fastq',fa:'fasta'};
  const subjects=new Set(['rnaseq','singlecell','hic','genome']);
  const entries=Object.entries(words).flatMap(([key,s])=>s.split('|').map(token=>[token,key]));
  for(const fmt of formats.concat(Object.keys(aliases)))entries.push([fmt,'@'+(aliases[fmt]||fmt)]);
  // Longest complete tokens; do not silently drop unrecognised qualifiers.
  entries.sort(([a],[b])=>b.length-a.length);
  const labels=Object.fromEntries(Object.entries(words).map(([k,v])=>[k,[v.split('|')[0],v.split('|').find(x=>/^[a-z]/.test(x))]]));
  function parse(raw){
    let text=String(raw).normalize('NFKC').toLowerCase().trim().replace(/->/g,'→');
    if(!text||text.length>180||/(?:^|\s)--?[a-z]|^taf-/.test(text))return null;
    text=text.replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/gu,'').replace(/\s+/gu,' ');
    const keys=new Set(),types=[],tokens=[];
    while(text){
      const sep=text.match(/^[\s,，。?！!；;：:]+/u);
      if(sep){text=text.slice(sep[0].length);continue}
      const pair=entries.find(([t])=>text.startsWith(t)&&!(/[a-z0-9]$/.test(t)&&/[a-z0-9._+-]/.test(text[t.length]||'')));
      if(!pair)return null;
      const [token,key]=pair;
      text=text.slice(token.length);
      if(key==='skip')continue;
      tokens.push(key);
      if(key[0]==='@')types.push(key.slice(1));else keys.add(key);
    }
    const has=k=>keys.has(k);
    const order=has('coordinate')?'coordinate':has('byname')?'byname':'';
    if(order){
      if(!has('sort')||has('coordinate')&&has('byname'))return null;
      keys.delete(order);
    }
    const topic=[...keys].filter(k=>subjects.has(k));
    if(topic.length>1||types.length>2)return null;
    if(has('count')&&has('length'))return null;
    const metric=has('count')?'count':has('length')?'length':'';
    const aggregate=has('report')&&(has('stats')||has('aggregate')||has('merge'));
    const seq=has('sequence')||/(?:序列长度|读长|去重(?:复)?序列|\b(?:read|sequence) lengths?\b|\bremove duplicate (?:reads|sequences)\b)/i.test(raw);
    const file=has('file')||/\b(?:combine|concatenate) files\b/i.test(raw);
    for(const k of ['sequence','file',...topic])keys.delete(k);
    if(has('report')){
      if(!has('qc'))return null;
      keys.delete('qc');
      if(aggregate)for(const k of ['stats','aggregate','merge'])keys.delete(k);
    }
    if(has('distribution')&&has('length')){keys.delete('length');keys.delete('stats')}
    if(has('count')||has('length')){keys.delete('count');keys.delete('length');keys.add('stats')}
    if(has('aggregate')&&!has('report')){keys.delete('aggregate');keys.add('merge')}
    if(keys.size>1||(!keys.size&&!topic.length))return null;
    const key=[...keys][0]||topic[0];
    if(types.length>1&&key!=='convert')return null;
    if(types.length===2&&tokens.indexOf('convert')>tokens.lastIndexOf('@'+types[1]))return null;
    if(tokens.length===1&&!topic.length&&/^[a-z0-9_-]+$/i.test(String(raw).trim()))return null;
    return {key,types,metric,aggregate,topic:topic[0],seq,file,...order?{order}:{}};
  }
  // Score the same per-use fact both for the global shards and an open
  // release. Qualifiers must match this use, not another use of the entry.
  function score(q,[key,base,formats,from,to,attrs],isApp=false){
    if(key!==q.key||q.types.some(f=>!formats.includes(f)))return -1;
    if(q.key==='convert'){
      if(q.types.length===2&&(!isApp||from&&to)&&(q.types[0]!==from||q.types[1]!==to))return -1;
      if(q.types.length===1&&(!isApp||from)&&from!==q.types[0]&&!attrs.includes('from:'+q.types[0]))return -1;
    }
    if(q.topic&&q.topic!==q.key&&!attrs.includes(q.topic))return -1;
    if(q.seq&&!attrs.includes(q.key==='extract'?'extractseq':q.key==='dedup'?'bysequence':'sequence'))return -1;
    if(q.metric&&!attrs.includes(q.metric)||q.aggregate&&!attrs.includes('aggregate'))return -1;
    if(q.order&&!attrs.includes(q.order))return -1;
    if(q.key==='stats'&&(q.seq||q.types.some(f=>f==='fasta'||f==='fastq'))&&!attrs.includes('seqstats'))return -1;
    if(q.key==='distribution'&&q.metric==='length'&&q.seq&&!attrs.includes('readlength'))return -1;
    return base+(q.file&&attrs.includes('file')?6:0)+(q.types[0]===from?5:0);
  }
  function rank(q,rows,meta){
    const hits=[],apps=new Map(),notes=new Map();
    for(const [id,vs,base,formats,from,to,attrs] of rows){
      const relevance=score(q,[q.key,base,formats,from,to,attrs],id<meta.v.length);
      if(relevance<0)continue;
      const hint=attrs.find(a=>a.startsWith('lead:'))||
        (q.aggregate&&attrs.includes('metrics')?'metrics':q.file&&attrs.includes('stream')?'redirect':
          attrs.find(a=>a==='stream'||a==='directory'||q.key==='stats'&&a==='subset'));
      if(hint)notes.set(id,hint);
      const preferred=vs.slice().sort((a,b)=>Number(meta.v[b][3])-Number(meta.v[a][3])||meta.v[b][1].localeCompare(meta.v[a][1],'en',{numeric:true}))[0];
      const [app,version,,def]=meta.v[preferred];
      const source=id<meta.v.length?'metadata':'usage';
      hits.push({id,score:relevance+(def?3:0),version,app,source,hint});
    }
    hits.sort((a,b)=>Number(b.source==='usage')-Number(a.source==='usage')||b.score-a.score||a.id-b.id);
    // Preserve the same tie-breaks in every directory, independent of DOM order.
    for(const h of hits)if(!apps.has(h.app))apps.set(h.app,{...h,order:apps.size});
    return {ids:hits.filter(h=>h.source==='usage'||apps.get(h.app).id===h.id).map(h=>h.id),apps,notes};
  }
  function explain(hint,zh){
    const text={
      stream:['需要标准输入','Requires stdin'],
      redirect:['文件需通过标准输入读取','Read the file via stdin'],
      subset:['仅统计符合条件的记录','Counts qualifying records only'],
      metrics:['汇总本次分析的指标','Aggregates metrics from this run'],
      directory:['注意目录输入','Check directory input'],
      'lead:plots':['读段可视化','Read visualization'],
      'lead:qc':['读段质控报告','Read QC reports'],
      'lead:summary':['含质控报告，统计项需核对','QC reports; check the metrics'],
      'lead:toolkit':['序列文件处理','Sequence file processing']
    };
    return text[hint]?.[zh?0:1]||'';
  }
  function describe(q,zh){
    const key=q.aggregate?'aggregate':q.key;
    if(key==='report')return zh?'质控报告':'QC reports';
    return [labels[key][zh?0:1],...(q.aggregate?[zh?'质控报告':'QC reports']:[]),
      ...(q.order?[labels[q.order][zh?0:1]]:[]),...(q.metric?[labels[q.metric][zh?0:1]]:[]),q.types.map(f=>f.toUpperCase()).join(' → ')].filter(Boolean).join(' · ');
  }
  return {parse,score,rank,describe,explain,subjects,words,formats};
});
