// The legacy Flow articles have independent inbound links and embedded assets.
// Only carry over the reviewed public Git blobs, never walk a checkout at upload.
import fs from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {relPath} from '../common.mjs';
const list=JSON.parse(fs.readFileSync(new URL('./retained.json',import.meta.url)));
export function validateBlob(name,b){
  const id=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
  assert.equal(id,list[name],'Legacy public resource changed: '+name);
}
export function retained(dir){
  const result=new Map();
  for(const name of Object.keys(list)){
    assert(name.startsWith('flows/')||['assets/taffish-logo.png','styles.css'].includes(name));
    const path=join(dir,relPath(name));
    assert(fs.lstatSync(path).isFile(),'Legacy file missing: '+name);
    const b=fs.readFileSync(path);
    validateBlob(name,b);
    result.set(name,b);
  }
  return result;
}
export const retainedPaths=new Set(Object.keys(list));
