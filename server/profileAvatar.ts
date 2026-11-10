/** Accept a small JPEG only; strip metadata segments before account storage. */
export function cleanAvatar(value:unknown):string|null{
 if(value===null)return null;
 if(typeof value!=='string'||value.length>120000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('invalid_avatar');
 const input=Buffer.from(value.slice(23),'base64');
 if(input.length>90000||input[0]!==255||input[1]!==216)throw Error('invalid_avatar');
 const kept=[input.subarray(0,2)];let offset=2,dimensions=false;
 while(offset<input.length){
  if(input[offset]!==255)throw Error('invalid_avatar');
  const start=offset;while(input[offset]===255)offset++;const marker=input[offset++];
  if(marker===0xd9)break;
  if(marker===0xda){if(!dimensions||input[input.length-2]!==255||input[input.length-1]!==217)throw Error('invalid_avatar');kept.push(input.subarray(start));return 'data:image/jpeg;base64,'+Buffer.concat(kept).toString('base64');}
  const length=input.readUInt16BE(offset);if(length<2||offset+length>input.length)throw Error('invalid_avatar');
  if([0xc0,0xc1,0xc2].includes(marker)){if(length<8||input.readUInt16BE(offset+3)!==256||input.readUInt16BE(offset+5)!==256)throw Error('invalid_avatar');dimensions=true;}
  if(!((marker>=0xe0&&marker<=0xef)||marker===0xfe))kept.push(input.subarray(start,offset+length));
  offset+=length;
 }
 throw Error('invalid_avatar');
}
