(() => {
 'use strict';
 const SIZE=256,MAX_SOURCE_BYTES=8*1024*1024,MAX_PIXELS=24*1000*1000,MAX_DIMENSION=16384,MAX_DATA_URL_LENGTH=120000;
 const TYPES=new Set(['image/jpeg','image/png','image/webp']);
 const jpeg=/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
 const failure=code=>Object.assign(new Error('Avatar '+code),{code});
 const startsWith=(bytes,signature,offset=0)=>signature.every((byte,i)=>bytes[offset+i]===byte);
 function supportedHeader(type,bytes){
  if(type==='image/jpeg')return startsWith(bytes,[0xff,0xd8,0xff]);
  if(type==='image/png')return startsWith(bytes,[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  return startsWith(bytes,[0x52,0x49,0x46,0x46])&&startsWith(bytes,[0x57,0x45,0x42,0x50],8);
 }

 // Draw into a fresh canvas: only the cropped JPEG pixels survive, not EXIF metadata.
 // All inputs are local; object URLs and the temporary canvas are released on every path.
 async function process(file){
  if(!file||!TYPES.has(file.type))throw failure('type');
  if(!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_SOURCE_BYTES)throw failure('size');
  // The picker MIME is not authoritative: browsers also decode a GIF renamed as JPEG.
  if(typeof file.slice!=='function')throw failure('type');
  let header;
  try{header=new Uint8Array(await file.slice(0,12).arrayBuffer());}catch{throw failure('decode');}
  if(!supportedHeader(file.type,header))throw failure('type');
  let url='',image=null,canvas=null;
  try{
   try{url=URL.createObjectURL(file);image=new Image();}catch{throw failure('decode');}
   image.decoding='async';
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(failure('decode')),20000);
    const finish=action=>{clearTimeout(timer);action();};
    image.onload=()=>finish(resolve);
    image.onerror=()=>finish(()=>reject(failure('decode')));
    image.src=url;
   });
   const width=image.naturalWidth,height=image.naturalHeight;
   if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>MAX_DIMENSION||height>MAX_DIMENSION||width*height>MAX_PIXELS)throw failure('dimensions');
   try{
    canvas=document.createElement('canvas');canvas.width=SIZE;canvas.height=SIZE;
    const context=canvas.getContext('2d');if(!context)throw failure('encode');
    context.fillStyle='#ffffff';context.fillRect(0,0,SIZE,SIZE);
    const side=Math.min(width,height);
    context.drawImage(image,(width-side)/2,(height-side)/2,side,side,0,0,SIZE,SIZE);
    for(const quality of [.82,.65]){
     const result=canvas.toDataURL('image/jpeg',quality);
     if(jpeg.test(result)&&result.length<=MAX_DATA_URL_LENGTH)return result;
    }
    throw failure('encode');
   }catch(error){throw error?.code==='encode'?error:failure('encode');}
  }finally{
   if(image){image.onload=null;image.onerror=null;image.removeAttribute('src');}
   if(url)URL.revokeObjectURL(url);
   if(canvas){canvas.width=0;canvas.height=0;}
  }
 }
 window.DentalDemoAvatar=Object.freeze({process,SIZE,MAX_SOURCE_BYTES,MAX_PIXELS,MAX_DIMENSION,MAX_DATA_URL_LENGTH});
})();
