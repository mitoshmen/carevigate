import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const source=fs.readFileSync(path.resolve('demo/avatar.js'),'utf8');
const photo='data:image/jpeg;base64,/9j/2Q==';
function setup(options:{width?:number,height?:number,decodeError?:boolean,drawError?:boolean,noContext?:boolean,encoded?:string[]}={}){
 const events:{created:string[],revoked:string[],draw:any[][],fills:any[][],encoded:any[][],canvas:any}= {created:[],revoked:[],draw:[],fills:[],encoded:[],canvas:null};
 class ImageMock{
  onload:(()=>void)|null=null;onerror:(()=>void)|null=null;decoding='';
  naturalWidth=options.width??640;naturalHeight=options.height??480;
  set src(value:string){queueMicrotask(()=>options.decodeError?this.onerror?.():this.onload?.());}
  removeAttribute(){}
 }
 const canvas={width:0,height:0,getContext:()=>options.noContext?null:{fillStyle:'',fillRect:(...args:any[])=>events.fills.push(args),drawImage:(...args:any[])=>{events.draw.push(args);if(options.drawError)throw new Error('Canvas error');}},toDataURL:(...args:any[])=>{events.encoded.push(args);return options.encoded?.[events.encoded.length-1]??photo;}};
 events.canvas=canvas;
 const window:{DentalDemoAvatar?:any}={};
 vm.runInNewContext(source,{window,Image:ImageMock,URL:{createObjectURL:()=>{events.created.push('blob:test');return'blob:test';},revokeObjectURL:(url:string)=>events.revoked.push(url)},document:{createElement:()=>canvas},setTimeout,clearTimeout});
 return{api:window.DentalDemoAvatar,events};
}
const headers:{[type:string]:number[]}={'image/jpeg':[0xff,0xd8,0xff],'image/png':[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a],'image/webp':[0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50]};
const file=(type='image/jpeg',size=1024,header=headers[type]||[])=>({type,size,slice:()=>({arrayBuffer:async()=>new Uint8Array(header).buffer})});

describe('local avatar image processing boundaries',()=>{
 it('rejects unsupported files and empty or oversized sources before decoding',async()=>{
  const {api,events}=setup();
  await expect(api.process(file('image/svg+xml'))).rejects.toMatchObject({code:'type'});
  await expect(api.process(null)).rejects.toMatchObject({code:'type'});
  await expect(api.process(file('image/jpeg',0))).rejects.toMatchObject({code:'size'});
  await expect(api.process(file('image/jpeg',api.MAX_SOURCE_BYTES+1))).rejects.toMatchObject({code:'size'});
  expect(events.created).toEqual([]);
 });
 it('rejects mislabeled GIF, SVG and mismatched allowed headers before decoding',async()=>{
  const {api,events}=setup();
  for(const header of [[0x47,0x49,0x46,0x38,0x39,0x61],[0x3c,0x73,0x76,0x67],[]]){
   for(const type of ['image/jpeg','image/png','image/webp']){
    await expect(api.process(file(type,1024,header))).rejects.toMatchObject({code:'type'});
   }
  }
  await expect(api.process(file('image/jpeg',1024,headers['image/png']))).rejects.toMatchObject({code:'type'});
  expect(events.created).toEqual([]);
 });
 it('reports a failed local file read before allocating a source URL',async()=>{
  const {api,events}=setup();
  await expect(api.process({type:'image/jpeg',size:100,slice:()=>({arrayBuffer:async()=>{throw new Error('Read failed');}})})).rejects.toMatchObject({code:'decode'});
  expect(events.created).toEqual([]);
 });
 it('crops the centre to a small JPEG and releases the local source and temporary canvas',async()=>{
  const {api,events}=setup();
  await expect(api.process(file('image/png'))).resolves.toBe(photo);
  expect(events.draw[0].slice(1)).toEqual([80,0,480,480,0,0,256,256]);
  expect(events.fills).toEqual([[0,0,256,256]]);
  expect(events.encoded).toEqual([['image/jpeg',.82]]);
  expect(events.revoked).toEqual(['blob:test']);
  expect(events.canvas.width).toBe(0);expect(events.canvas.height).toBe(0);
 });
 it('releases corrupt images without trying to render them',async()=>{
  const {api,events}=setup({decodeError:true});
  await expect(api.process(file('image/webp'))).rejects.toMatchObject({code:'decode'});
  expect(events.draw).toEqual([]);expect(events.revoked).toEqual(['blob:test']);
 });
 it('rejects empty and excessive decoded dimensions before creating a canvas',async()=>{
  for(const dimensions of [{width:0},{width:8000,height:8000},{width:20000,height:1}]){
   const {api,events}=setup(dimensions);
   await expect(api.process(file())).rejects.toMatchObject({code:'dimensions'});
   expect(events.draw).toEqual([]);expect(events.revoked).toEqual(['blob:test']);
  }
 });
 it('reduces JPEG quality once when the first output exceeds the persistence budget',async()=>{
  const {api,events}=setup({encoded:['data:image/jpeg;base64,'+'a'.repeat(120000),photo]});
  await expect(api.process(file())).resolves.toBe(photo);
  expect(events.encoded).toEqual([['image/jpeg',.82],['image/jpeg',.65]]);
  expect(events.revoked).toHaveLength(1);
 });
 it('rejects unsupported or oversized encoder output while releasing resources',async()=>{
  for(const encoded of [['data:image/png;base64,aA==','data:,'],['data:image/jpeg;base64,'+'a'.repeat(120000),'data:image/jpeg;base64,'+'a'.repeat(120000)]]){
   const {api,events}=setup({encoded});
   await expect(api.process(file())).rejects.toMatchObject({code:'encode'});
   expect(events.revoked).toEqual(['blob:test']);expect(events.canvas.width).toBe(0);
  }
 });
 it('reports canvas failures and cleans up without leaking a source URL',async()=>{
  for(const options of [{noContext:true},{drawError:true}]){
   const {api,events}=setup(options);
   await expect(api.process(file())).rejects.toMatchObject({code:'encode'});
   expect(events.revoked).toEqual(['blob:test']);expect(events.canvas.width).toBe(0);
  }
 });
});
