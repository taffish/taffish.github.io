// Authoring data only. Each rule must have a separately implemented replay
// and both accepting and rejecting fixtures. No prose is interpreted as code.
const pair=(zh,en)=>({zh,en});
const table='item\tvalue\nA\t2\nA\t2\nB\t5\n';
const moved='item\tvalue\nB\t5\nA\t2\nA\t2\n';
const source={software:'fixture',release:'1-r1',interface:'a'.repeat(64),input:'b'.repeat(64)};
const audit={type:'engineering',date:'2026-12-14',reviewer:'Hub · AI',revision:1};
export const methods=[
  {id:'identity',review:audit,
    title:pair('用的是同一份资料吗？','Did you use the same resources?'),
    summary:pair('先对软件、描述与输入，再比较输出。','Compare software, description and input before comparing results.'),
    use:pair('复核原分析时，先从项目记录找出原来的软件和输入。新建项目才考虑当前推荐版。','For a reproduction, recover the original software and inputs from the project. A recommended release is a lead for new work.'),
    rule:pair('示例只核对软件名、完整版本、描述和输入的 SHA-256。少一个就不能确认；发现明确差异先记为不一致。','This example checks the name, full release, description SHA-256 and input SHA-256. Known differences take priority; missing facts prevent a match.'),
    limit:pair('四项相同也不证明运行过。还要核对源码、环境、数据库、参数与结果；替换方案须先取得同意。','Matching these four fields does not prove a run. Check source, environment, databases, settings and outputs. Agree on substitutions first.'),
    source:{title:'W3C PROV-DM §5.1',url:'https://www.w3.org/TR/prov-dm/#component1',
      scope:pair('实体与活动的区分。四项比较是本站示例。','Distinction between entities and activities. The four checks are local to this example.')},
    reference:source,cases:[
      ['same',pair('记录完整且相同','Matching records'),{...source},'match'],
      ['changed',pair('名称相同，包装版不同','Same name, different release'),{...source,release:'1-r2'},'different'],
      ['missing',pair('缺少描述摘要','No description hash'),{...source,interface:null},'unknown']
    ]},
  {id:'bytes',review:audit,
    title:pair('文件有变化吗？','Did the file change?'),
    summary:pair('交付原件时，逐字节核对。','Check exact bytes when delivering an original.'),
    use:pair('适合固定的原始文件和分发制品。先确定比较的是压缩包还是解压后的原文。','For a fixed artifact, name the object first: archive or decompressed content.'),
    rule:pair('比较示例字符串对应的 UTF-8 字节，同时记录长度与 SHA-256。换行和行序也参与比较。','Compare the UTF-8 bytes and record their length and SHA-256. Line endings and order count.'),
    limit:pair('字节有差异不一定意味着数据内容有差异。摘要本身也不能证明来源。','Different bytes can encode equivalent data. A checksum alone does not establish origin.'),
    source:{title:'RFC 8493 §2.1.3',url:'https://www.rfc-editor.org/rfc/rfc8493.html#section-2.1.3',
      scope:pair('文件与校验值的对应。示例不是完整的 BagIt 包。','File-to-checksum mapping. This is not a complete BagIt package.')},
    reference:table,cases:[
      ['same',pair('原件副本','Exact copy'),table,'match'],
      ['order',pair('只改行序','Reordered rows'),moved,'different'],
      ['newline',pair('去掉末尾换行','Final newline removed'),table.slice(0,-1),'different']
    ]},
  {id:'rows',review:audit,
    title:pair('表格记录真的相同吗？','Do the table records match?'),
    summary:pair('允许换行序，保留每条记录的出现次数。','Ignore row order but preserve every occurrence.'),
    use:pair('适用于顺序没有含义、重复有含义的表。先核对列名、列序、单位和字段含义。','For unordered rows where duplicates matter. Verify column names, order, units and meaning first.'),
    rule:pair('此例固定两列 TSV。按完整行精确计数，逐项比较次数，不去重、不做数字近似。','For this two-column TSV, count exact whole rows and compare every count. No deduplication or numeric rounding.'),
    limit:pair('不适用于时间序列、带引号的多行字段或需容差的数值。总行数和去重集合相同仍可能不一致。','Not for time series, quoted multiline cells or values requiring tolerance. Equal row totals and distinct sets are insufficient.'),
    source:{title:'Python · collections.Counter',url:'https://docs.python.org/3/library/collections.html#collections.Counter',
      scope:pair('多重集合的计数概念。TSV 比较规则由本站定义。','Multiset counts. The TSV policy is specific to this example.')},
    reference:table,cases:[
      ['order',pair('只改行序','Reordered rows'),moved,'match'],
      ['duplicate',pair('重复次数变了','Duplicate counts changed'),'item\tvalue\nA\t2\nB\t5\nB\t5\n','different'],
      ['schema',pair('表头变了，先核对含义','Changed header; check meaning first'),'item\tscore\nA\t2\nA\t2\nB\t5\n','unknown']
    ]}
];
