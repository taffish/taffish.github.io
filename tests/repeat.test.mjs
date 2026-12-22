import test from 'node:test';
import assert from 'node:assert/strict';
import {repeatGuide,repeatSection} from '../portal/repeat.mjs';
import {CAP,size} from '../ai/text.mjs';

function fixture(){
  const commit='f'.repeat(40),digest='sha256:'+'d'.repeat(64);
  return {
    item:{source_commit:commit,status:'package',profile:'help-v1',revision:2,sha256:'a'.repeat(64)},
    v:{app:'fixture',version:'1.0-r4',repository:'https://github.com/taffish/fixture',
      platform:['linux/arm64'],raw:{container:{image:'example.invalid:1.0-r4',digest},
        dependencies:{'taf-sub':'2.0-r3'},
        smoke:{backend_results:{
          docker:{source_commit:commit,image_digest:digest,status:'failed',platform:'linux/arm64'},
          podman:{source_commit:commit,image_digest:'stale',status:'passed'},
          apptainer:{source_commit:'stale',image_digest:digest,status:'passed'}
        }}}},
    commands:[{p:{stdin:'$(inputs.source.path)',inputs:[{type:'File'},{
      type:['null',{type:'array',items:{type:'record',fields:[{type:'Directory[]?'}]}}]}],
      'taffish:form':{effects:[{kind:'overwrite',when:{}}]},
      'taffish:coverage':{gaps:[{area:'results',impact:'prediction'}]}},
      uses:[{s:{context:{stdin:'unused'},interaction:{requires:[]}}}]},
    {p:{doc:'delete',inputs:[]},uses:[
      {s:{context:{stdin:'optional'},inputScope:'open'}},
      {s:{context:{stdin:'required'},interaction:{requires:['desktop']}}}
    ]}]
  };
}

test('Web and AI notes agree on identity, provenance and release-level conditions',()=>{
  const r=fixture(),md=repeatGuide(r),en=repeatSection('en',r),zh=repeatSection('zh',r);
  assert.match(md,/^# Reproduction notes/);
  assert.match(zh,/复现记录/);
  for(const text of [md,en,zh]){
    for(const value of ['fixture 1.0-r4',r.v.raw.container.digest,r.item.source_commit,r.item.sha256,'taf-sub 2.0-r3',
      'rev 2','docker linux/arm64 failed','File, Directory','desktop','overwrite','results/prediction'])assert(text.includes(value),value);
    assert.doesNotMatch(text,/passed|undefined|delete/);
  }
  assert.match(md,/Bundled/);
  assert.match(md,/Entries with file-backed stdin: 1/);
  assert.match(md,/Uses: 1 required · 1 optional/);
  assert.match(md,/Uses with unspecified interaction: 1/);
  assert.match(md,/Uses with open scope: 1/);
});

test('Missing and catalog guides, no image or smoke facts and no implicit upgrade',()=>{
  const r=fixture();
  r.item={status:'missing',source_commit:r.item.source_commit};
  r.v.raw={dependencies:{'taf-sub':null}};
  assert.match(repeatGuide(r),/Missing in this build/);
  assert.match(repeatSection('zh',r),/未固定/);
  r.commands=[];
  r.item={...r.item,status:'catalog',profile:'help-v1',revision:7};
  assert.match(repeatGuide(r),/help-v1 · rev 7/);
  assert.doesNotMatch(repeatGuide(r),/overwrite|External stdin|Index smoke|Image digest|undefined/);
});

test('Untrusted metadata cannot create a link or HTML; exceptional records stay bounded',()=>{
  const r=fixture();
  r.v.raw.upstream={version:'v1\n[bad](fake.md)\n<script>'};
  assert.doesNotMatch(repeatSection('en',r),/<script>/);
  assert.match(repeatGuide(r),/^    Upstream version: v1 \[bad\]/m);
  r.v.raw.dependencies={'taf-sub':'✓'.repeat(CAP)};
  assert(size(repeatGuide(r))<=CAP);
  assert.match(repeatGuide(r),/Details exceed/);
});
