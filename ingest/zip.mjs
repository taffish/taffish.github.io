// Read only the deterministic Interface Catalog ZIP subset. No filesystem extraction.
import {inflateRawSync, crc32} from 'node:zlib';
import assert from 'node:assert/strict';

export function members(data, count) {
  assert(data.length<=8*1024**2&&count===2,'ZIP envelope');
  const end=data.length-22;
  const u16=p=>data.readUInt16LE(p), u32=p=>data.readUInt32LE(p);
  assert.ok(end>=0 && u32(end)===0x06054b50 && !u32(end+4) && !u16(end+20),'ZIP end');
  assert.ok(count===u16(end+8)&&count===u16(end+10)&&count<65535,'ZIP count');
  let cursor=u32(end+16), offset=0, total=0;
  const central=cursor, files=new Map();
  assert.equal(central+u32(end+12),end,'ZIP directory');
  for(let i=0;i<count;i++){
    assert.ok(u32(cursor)===0x02014b50 && u32(offset)===0x04034b50 &&
      !u16(cursor+34) && u32(cursor+42)===offset,'ZIP entry');
    assert.ok(data.subarray(cursor+8,cursor+30).equals(data.subarray(offset+6,offset+28)),
      'ZIP local/central mismatch');
    const flags=u16(cursor+8), method=u16(cursor+10), size=u32(cursor+24);
    const packed=u32(cursor+20), n=u16(cursor+28);
    assert.ok(flags===0 && method===8 && u32(cursor+38)===0x81a40000 && u32(cursor+12)===0x00210000,'ZIP encoding');
    assert.ok(size>0 && size<=32*1024**2 && (total+=size)<=64*1024**2,'ZIP size budget');
    const name=data.toString('latin1',cursor+46,cursor+46+n);
    assert.equal(name,data.toString('latin1',offset+30,offset+30+n));
    assert.ok(/^[A-Za-z0-9_.+\/-]+$/.test(name)&&!files.has(name)&&
      name.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Invalid ZIP path: '+name);
    assert.equal(name,['interface.cwl','review.json'][i],'Unexpected catalog member');
    assert(!u16(offset+28)&&!u16(cursor+30)&&!u16(cursor+32),'ZIP extra data');
    const start=offset+30+n+u16(offset+28);
    offset=start+packed;
    assert.ok(offset<=central,'ZIP bounds');
    const bytes=data.subarray(start,offset);
    const {buffer:file,engine}=inflateRawSync(bytes,{maxOutputLength:size,info:true});
    assert.equal(engine.bytesWritten,bytes.length,'Trailing deflate bytes');
    assert.ok(file.length===size && crc32(file)===u32(cursor+16),'ZIP checksum: '+name);
    files.set(name,file);
    cursor+=46+n+u16(cursor+30)+u16(cursor+32);
  }
  assert.ok(offset===central && cursor===end,'ZIP end boundary');
  return files;
}
