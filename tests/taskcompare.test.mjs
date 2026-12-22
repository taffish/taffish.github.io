import assert from 'node:assert/strict';
import test from 'node:test';
import {buildPortal} from '../portal/index.mjs';
import {taskHints,comparisonFacts} from '../portal/search.mjs';
import {compare} from '../ai/compare.mjs';
import {CAP,size} from '../ai/text.mjs';

function fixture(version,stdin,reviewed){
  const app='sample-tool';
  const s={key:'totals',label:'Summarize rows',doc:'Read records.',context:{stdin},
    inputs:[{input:'source'}],results:['text'],
    ...(reviewed?{inputScope:'closed',evidence:['manual']}:{} )};
  const p={id:'#view',baseCommand:['taf-sample-tool','view'],
    inputs:[{id:'source',label:'CSV rows'},{id:'irrelevant',label:'HTML'}],
    'taffish:streams':{stdin:{formatHint:'JSON'},stdout:{formatHint:'TSV'}},
    'taffish:form':{results:[
      {key:'text',kind:'stdout',doc:'Archive as PDF',when:{op:'defined',ref:{input:'source'}}},
      {key:'unrelated',kind:'directory',doc:'YAML'}],
      effects:reviewed?[{kind:'overwrite',when:{op:'defined',ref:{input:'target'}}}]:[]},
    'taffish:coverage':{effects:reviewed?'partial':'unknown'}};
  const v={app,version,kind:'tool',help:true,entries:1,usages:1,summary:'Reference',command:'taf-'+app};
  const item=reviewed?{profile:'help-v1',status:'package',revision:4}:
    {profile:'help-v1',status:'catalog',revision:2};
  return {app,version,v,item,commands:[{p,slug:'view',uses:[{s,slug:s.key}],fields:[]}]};
}

test('format source, use result and entry risks are different kinds of evidence',()=>{
  const {p,uses:[{s}]}=fixture('1.0-r1','unused',true).commands[0];
  const h=taskHints(p,s);
  assert.deepEqual(h.mentions,{csv:['parameter'],tsv:['result'],pdf:['result']});
  assert.deepEqual(comparisonFacts(h,'tsv'),{source:'result',input:'unused',
    output:'stdout (conditional routes)',risks:'overwrite; incomplete',scope:'closed',basis:'1 source ref'});
  const file=taskHints({...p,stdin:'$(inputs.source.path)'},{...s,context:{stdin:'required'}});
  assert.equal(comparisonFacts(file,'json').input,'CWL file redirection');
  assert.deepEqual(file.mentions.json,['stdin']);
  const empty=taskHints({...p,'taffish:form':{},'taffish:coverage':{effects:'complete'}},s);
  assert.equal(comparisonFacts(empty,'csv').risks,'no native writes listed');
  assert.equal(comparisonFacts(empty,'csv').output,'not listed');
});

test('task-first navigation, edition boundaries and comparable facts survive HTML and text rendering',()=>{
  const rows=[fixture('1.0-r1','unused',false),fixture('1.0-r2','required',true)];
  const pages=new Map(),write=(name,text)=>pages.set(name,text);
  buildPortal({versions:rows.map(r=>r.v),rows,compare:true,write});
  compare(new Map([['sample-tool',rows]]),write);
  for(const lang of ['en','zh']){
    const home=pages.get(lang+'/tasks/index.html');
    assert.match(home,/class="task-choices".*href="topics\/csv\/statistics\/index.html"/);
    assert.doesNotMatch(home,/topics\/(html|yaml)\//);
    const page=pages.get(lang+'/tasks/topics/csv/statistics/index.html');
    assert.equal(page.match(/class="task-facts"/g).length,2);
    for(const version of ['1.0-r1','1.0-r2']){
      const row=page.split('<li>').find(v=>v.includes(version));
      assert(row.includes('version='+version+'&amp;command=view&amp;usage=totals'));
      assert(row.includes('/ai/sample-tool/'+version+'/index.md'));
      if(version==='1.0-r2'){
        assert.match(row,lang==='en'?/Bundled/:/随包/);
        assert.match(row,lang==='en'?/overwrite; incomplete/:/新建或替换 等，未核全/);
      }else{
        assert.match(row,lang==='en'?/no references listed/:/未列依据/);
        assert.doesNotMatch(row,/1\.0-r2|overwrite|替换/);
      }
    }
  }
  const text=pages.get('ai/compare/csv-statistics.md');
  assert(size(text)<=CAP);
  assert.match(text,/Mention: parameter · Entry write risks: unknown · no references listed/);
  assert.match(text,/Mention: parameter · Entry write risks: overwrite; incomplete · 1 source ref/);
  assert.match(pages.get('ai/compare/tsv-statistics.md'),/Mention: result/);
  assert.doesNotMatch(pages.get('ai/compare/json-statistics.md'),/1\.0-r1/);
  assert(!pages.has('ai/compare/html-statistics.md'));
});
