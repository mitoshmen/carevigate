import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {blockPanoramic,xrayPausedResponse,XRAY_PAUSED_MESSAGE} from './xrayPause';
function fakeRes(){const res:any={statusCode:200,body:undefined,headers:{}};res.set=(k:string,v:string)=>{res.headers[k]=v;return res;};res.status=(c:number)=>{res.statusCode=c;return res;};res.json=(b:unknown)=>{res.body=b;return res;};return res;}
describe('patient X-ray pause until the Ministry of Health replies',()=>{
 it('refuses panoramic images and lets tooth photos through',()=>{
  const res=fakeRes(),next=vi.fn();
  blockPanoramic({body:{kind:'panoramic'}} as any,res,next);
  expect(next).not.toHaveBeenCalled();expect(res.statusCode).toBe(403);expect(res.body).toEqual({error:XRAY_PAUSED_MESSAGE,xrayPaused:true});
  const ok=fakeRes(),go=vi.fn();blockPanoramic({body:{kind:'photo'}} as any,ok,go);expect(go).toHaveBeenCalledOnce();expect(ok.statusCode).toBe(200);
 });
 it('answers 403 without caching',()=>{const res=fakeRes();xrayPausedResponse({} as any,res);expect(res.statusCode).toBe(403);expect(res.headers['Cache-Control']).toBe('no-store');});
 it('wires every patient X-ray route to the pause and keeps the owner detector',()=>{
  const src=readFileSync('server/_core/index.ts','utf8');
  expect(src).toContain("app.get('/api/dental/detector',xrayPausedResponse)");
  expect(src).toContain("app.post('/api/dental/detector/preview',xrayPausedResponse)");
  expect(src).toContain("inferenceRouter.post('/detect',xrayPausedResponse)");
  expect(src).toContain("inferenceRouter.post('/report',xrayPausedResponse)");
  expect(src).toMatch(/blockPanoramic, imageReview\)/);
  expect(src).toContain('xrayPaused:true');
  expect(readFileSync('server/ownerAuth.ts','utf8')).toContain('registerOwnerDetector(app,authorized,sameOrigin)');
  const ui=readFileSync('demo/image-review.js','utf8');expect(ui).not.toContain('value="panoramic"');expect(ui).toContain('ждём ответа Минздрава РК');
 });
});
