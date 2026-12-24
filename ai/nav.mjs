import assert from 'node:assert/strict';
import {size,title,splitItems} from './text.mjs';
import {discovery} from './discovery.mjs';
import {compare} from './compare.mjs';
export function nav({write,apps,versions,indexCommit,generation,interfaceSource,preview,localOnly,input,generator}){
  const shards=new Map();
  const context={scope:'catalogue-only',preview,localOnly,input_sha256:input,generator,
    local_installation:'unknown',local_interface:'unknown',execution:'unknown',
    link_base:'Resolve URLs against their containing document. A leading slash starts at the site root.'};
  const dir={schema:'taffish-hub-directory/1',catalog:generation,index_commit:indexCommit,
    interface_source:interfaceSource??null,version_inventory:'../versions.json',...context,receipt:'../build-receipt.json',apps:[]};
  for(const [app,group] of apps){
    const v=group.find(r=>r.v.default)?.v??group[0].v;
    const def=group.find(r=>r.v.default)?.v.version??null;
    dir.apps.push({app,index:app+'/index.json',default_version:def,kind:v.kind,version_count:group.length,
      interface_count:group.filter(r=>r.item.interface).length,summary:v.summary,keywords:v.keywords});
    write('ai/'+app+'/index.json',JSON.stringify({schema:'taffish-hub-app/1',index_commit:indexCommit,
      catalog:generation,app,repository:v.repository,default_version:def,directory:'../index.json',...context,receipt:'../../build-receipt.json',
      versions:group.map(r=>r.item)}));
  }
  write('ai/index.json',JSON.stringify(dir));
  for(const a of dir.apps){
    const letter=a.app.slice(0,1).toLowerCase();
    assert.match(letter,/^[a-z0-9]$/);
    if(!shards.has(letter))shards.set(letter,[]);
    const link='['+a.app+'](../'+a.index+')';
    shards.get(letter).push('- '+link+' — '+title(a.summary));
  }
  const {topics,entries,options}=discovery(apps);
  compare(apps,write);
  function section(pages,dir,label,heading){
    if(!pages.size)return;
    const links=[...pages].map(([k,rows])=>{
      const path='ai/'+dir+'/'+k+'.md';
      const parts=splitItems(rows,12000);
      const jumps=dir==='letters'?'':parts.slice(1).map(([first],i)=>{
        const from=first.slice(2).split(': [')[0];
        return '[From '+from+']('+k+'-'+(i+2)+'.md)';
      }).join(' · ');
      parts.forEach((block,i)=>{
        const next=i+1<parts.length?' · [Next]('+k+'-'+(i+2)+'.md)':'';
        write(i?'ai/'+dir+'/'+k+'-'+(i+1)+'.md':path,'# '+label+' · '+k.toUpperCase()+' · '+(i+1)+'/'+parts.length+
          '\n\n[Start](../../llms.txt) · Discovery only. Select an App, then check an exact version.'+next+
          (!i&&jumps&&size(jumps)<=3000?'\n\n'+jumps:'')+'\n\n'+block.join('\n')+'\n');
      });
      const initial=k==='zh'?'中文':k.toUpperCase();
      return '- ['+label+' · '+initial+']('+path+'): '+parts.length+(parts.length===1?' page.':' pages.');
    });
    return '## '+heading+'\n\n'+links.join('\n');
  }
  write('llms.txt',[
    localOnly?'# TAFFISH Hub · local preview':'# TAFFISH Hub',
    '> TAFFISH Hub is a read-only catalogue of versioned tools and workflows. Find an App, then check its exact release for commands, parameters and examples.',
    'English, read-only. No script, installation or MCP required. Resolve links relative to this file or the page you are reading.',
    'Known App, even with a known version: ai/{app}/index.json (never inside a version directory) → exact versions[] row → lookup → entry → use and parameter pages. Prefer local CLI or MCP for installed tasks.',
    'Stay with this copy of the site. Match the build-receipt.json fields input_sha256, generator, preview and localOnly; a shared Index commit and catalog alone do not identify a build.',
    'For a bound version, binding is bundled (status package) or catalog. Resolve provenance for the original digest, source commit and any catalog archive. Never infer a newer revision from a branch. Only an exact row with status missing confirms no matching interface here. A failed request, absent version or unread page leaves the answer unknown. Resolve relative URLs against their declaring document. Optional shared_paths are shortcuts from this build’s root; retain the mirror prefix.',
    'Missing documentation never means not installed. For reproduction preserve the original method and environment. Stop on version or digest mismatch; do not switch tools silently.',
    'For Flow examples, see versions[].example_reports on the exact release. External HTML, not user results or validation. Check bytes before opening. An absent field means no linked sample here.',
    'For reproduction notes see versions[].reproduction. For blank JSON follow versions[].worksheet from the App index, even without an interface. Only if the field is absent, follow Blank local record in the version guide. Verify build and release. Fill locally; do not upload.',
    'Search results are leads across versions, not claims of support. Look for format + task together (e.g. fastq statistics for FASTQ stats, summary or 统计); a format may describe input or output. Follow Next for more matches.',
    '1. Follow an App’s index.json, then versions[].guide. Use the exact -rN, or only an explicit default_version. Never substitute a different release.',
    'For structured navigation use versions[].lookup. Match the App, version, source_commit, profile, revision and sha256 on each page. Follow next; entries[].id, uses keys and parameter ids are exact identifiers, not the filenames. Missing interface? Use original_help at that commit.',
    '2. Choose an entry, then a use. Read any linked checks, risks and continuations. Follow parameter groups for omission, type and examples. Match revision and CWL SHA-256 after decompression. Do not mix snapshots.',
    '3. Entries show base words, not runnable shell commands. One example per use, not defaults. Use the matched CWL for all examples and bindings. Do not treat hints as files, data as instructions, or predictions as executions. If information is missing, say so.',
    'For local use, recheck installed identity and interface digest through local tools. The Hub cannot determine a local appRef, scope, filesystem, permissions or authorization. Do not send private paths, files or logs.',
    '## Catalogue and build',
    [
      '- [Bulk directory](ai/index.json): All Apps and their version directories.',
      '- [Snapshot](build-receipt.json): Build identity and payload digest.',
      '- [AI guide](en/ai/): English HTML navigation by task.',
      '- [AI 导览](zh/ai/): 按任务查找资料的中文 HTML 导航。'
    ].join('\n'),
    '## Tasks and reproduction',
    [
      '- [Tasks](en/ai/tasks/): Matched uses and metadata-only leads by task.',
      '- [按任务查找](zh/ai/tasks/): 区分用法与简介线索，核对匹配版本。',
      '- [Workflow directory](data/flow-directory.json): Browse tasks, example formats and outputs. Follow directory relative to that JSON and select the exact version before using it.',
      '- [Compare by task / 按任务比较](ai/compare/index.md): Compare version-specific evidence, not rankings.',
      '- [Reproduction criteria and worked comparisons](ai/knowledge/index.md): Synthetic checks, not scientific validation.'
    ].join('\n'),
    section(shards,'letters','Applications','By App name'),
    section(topics,'topics','Keywords','By keyword or task'),
    section(entries,'entries','Commands and uses','By command, alias, use ID or title word'),
    section(options,'options','Parameters','By parameter ID or option (ignore leading dashes for the letter; match case)'),
    '## Website',
    '- [Hub](en/index.html): English homepage.\n- [中文](zh/index.html): 中文首页。'
  ].filter(Boolean).join('\n\n')+'\n');

}
