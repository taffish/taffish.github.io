import test from 'node:test';
import assert from 'node:assert/strict';
import rank from '../static/assets/search-rank.js';
const {field,reader,parse,identity}=rank;

test('launcher lookup keeps punctuation and complete packaging revisions',()=>{
  assert.deepEqual(parse('  ＴＡＦ-tool-a-v2.3.0-r10  '),{name:'tool-a',version:'2.3.0-r10'});
  assert.equal(identity('tool-a 2.3.0-r1','tool-a','taf-tool-a',['2.3.0-r10']),0);
  assert.equal(identity('tool-a v2.3.0-r10','tool-a','taf-tool-a',['2.3.0-r10']),4);
  assert.equal(identity('tool-a','tool.a','taf-tool.a'),0);
  assert.equal(identity('tool-a','other-tool-a','taf-other-tool-a'),2);
  assert.equal(identity('tool-a','tool-a-b','taf-tool-a-b'),3);
});

test('reader ranks command titles and aliases above descriptive mentions',()=>{
  const f=reader('STATS');
  const title=field('app stats','other description');
  const prefix=field('app stats-extra','');
  assert(f(title)>f(prefix));
  assert(f(prefix)>f(field('app unrelated','similar to stats')));
  assert.equal(reader('  ')(title),0);
});

test('reader combines terms only across a command and its own row; preserve option spelling',()=>{
  const group=field('measure','');
  const row=field('query -Q --Query','filter','-Q --Query');
  assert(reader('measure  -Q')(group,row)>0);
  assert.equal(reader('measure -q')(group,row),-1);
  assert.equal(reader('--query')(group,row),-1);
  assert.equal(reader('other -Q')(group,row),-1);
  assert.equal(reader('measure -Q')(group),-1);
  assert(reader('--Query')(group,row)>reader('--Que')(group,row));
  assert(reader('query')(group,row)>reader('query')(group,field('output','a query result')));
});
