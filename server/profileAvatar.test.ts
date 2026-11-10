import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {cleanAvatar} from './profileAvatar';
const jpeg=readFileSync(new URL('./fixtures/avatar-256.jpg',import.meta.url));
const url=(b:Buffer)=>'data:image/jpeg;base64,'+b.toString('base64');
describe('Account avatar boundary',()=>{
 it('keeps a prepared JPEG and permits removal',()=>{expect(cleanAvatar(url(jpeg))).toMatch(/^data:image\/jpeg;base64,/);expect(cleanAvatar(null)).toBeNull();});
 it('strips a metadata segment before storing the avatar',()=>{const comment=Buffer.from('private metadata');const length=Buffer.alloc(2);length.writeUInt16BE(comment.length+2);const supplied=Buffer.concat([jpeg.subarray(0,2),Buffer.from([255,254]),length,comment,jpeg.subarray(2)]);const cleaned=Buffer.from(cleanAvatar(url(supplied))!.slice(23),'base64');expect(cleaned.includes(comment)).toBe(false);});
 it('rejects active content, oversized payloads, malformed JPEG and wrong dimensions',()=>{
  for(const v of ['data:image/svg+xml;base64,PHN2Zz4=',url(Buffer.from('not jpeg')),url(readFileSync(new URL('./fixtures/avatar-512.jpg',import.meta.url))),'data:image/jpeg;base64,'+'A'.repeat(120000),{},undefined])expect(()=>cleanAvatar(v)).toThrow();
 });
});
