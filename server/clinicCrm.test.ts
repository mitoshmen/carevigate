import {describe,it,expect} from 'vitest';
import {crmStage,crmDueDate,caseInput,taskInput,markInput,visitSlot,slotPassed,monthsAgo} from './clinicCrm';
import {sheetFile} from './xlsx';
import {inflateRawSync} from 'node:zlib';
const id='123e4567-e89b-42d3-a456-426614174001';
describe('Operational CRM rules',()=>{
 it('uses booking status as truth even when an earlier contact stage remains',()=>{
  expect(crmStage('confirmed','waiting')).toBe('booked');expect(crmStage('completed','new')).toBe('completed');expect(crmStage('cancelled','contacted')).toBe('cancelled');expect(crmStage('requested',null)).toBe('new');expect(crmStage('requested','waiting')).toBe('waiting');
 });
 it('does not accept a manual booked stage or hidden clinical fields',()=>{
  const v={version:0,stage:'new',assigneeId:null,note:''};expect(caseInput.safeParse(v).success).toBe(true);expect(caseInput.safeParse({...v,stage:'booked'}).success).toBe(false);expect(caseInput.safeParse({...v,diagnosis:'x'}).success).toBe(false);
 });
 it('allows ordinary multiline notes but rejects control/bidi text',()=>{
  const v={version:1,stage:'contacted',assigneeId:id,note:'Позвонить после 18:00.\nУточнить удобное время.'};expect(caseInput.safeParse(v).success).toBe(true);expect(caseInput.safeParse({...v,note:'unsafe\u202e'}).success).toBe(false);
 });
 it('requires an explicit version and a valid responsible account identifier',()=>{
  expect(caseInput.safeParse({stage:'new',assigneeId:null,note:''}).success).toBe(false);expect(caseInput.safeParse({version:0,stage:'new',assigneeId:'any-patient',note:''}).success).toBe(false);
 });
 it('interprets task deadlines in Almaty, not the server timezone',()=>{
  expect(crmDueDate('2026-12-10T10:00',+new Date('2026-12-01T00:00:00Z')).toISOString()).toBe('2026-12-10T05:00:00.000Z');
 });
 it('rejects overflow calendar dates, past deadlines and deadlines over a year away',()=>{
  const now=+new Date('2026-12-01T00:00:00Z');for(const v of ['2027-02-31T10:00','2026-11-30T10:00','2028-01-01T10:00'])expect(()=>crmDueDate(v,now)).toThrow();
 });
 it('requires a task title, idempotency identifier and bounded input',()=>{
  const v={requestId:id,title:'Перезвонить',dueLocal:'2026-12-10T10:00',assigneeId:null};expect(taskInput.safeParse(v).success).toBe(true);expect(taskInput.safeParse({...v,title:''}).success).toBe(false);expect(taskInput.safeParse({...v,title:'x'.repeat(161)}).success).toBe(false);
 });
});
describe('A patient who did not come',()=>{
 const visit={status:'confirmed',confirmedDate:'2026-12-20',confirmedTime:'10:00'};
 it('shows only on a confirmed visit and never hides a finished or cancelled one',()=>{
  expect(crmStage('confirmed',null,true)).toBe('missed');expect(crmStage('completed',null,true)).toBe('completed');expect(crmStage('cancelled',null,true)).toBe('cancelled');expect(crmStage('requested','waiting',true)).toBe('waiting');
 });
 it('belongs to one agreed time, so a moved visit starts clean',()=>{
  expect(visitSlot(visit)).toBe('2026-12-20 10:00');expect(visitSlot({...visit,confirmedTime:'11:00'})).not.toBe(visitSlot(visit));
  expect(visitSlot({...visit,status:'completed'})).toBeNull();expect(visitSlot({...visit,confirmedDate:null})).toBeNull();
 });
 it('can be marked only after the agreed time in Almaty',()=>{
  expect(slotPassed('2026-12-20 10:00',+new Date('2026-12-20T04:59:00Z'))).toBe(false);expect(slotPassed('2026-12-20 10:00',+new Date('2026-12-20T05:01:00Z'))).toBe(true);expect(slotPassed(null)).toBe(false);
 });
 it('takes a version and one of two known marks',()=>{
  expect(markInput.safeParse({version:0,mark:'missed',on:true}).success).toBe(true);expect(markInput.safeParse({mark:'missed',on:true}).success).toBe(false);expect(markInput.safeParse({version:0,mark:'completed',on:true}).success).toBe(false);
 });
});
describe('Months since the last visit',()=>{
 it('stays inside shorter months and counts days in Almaty',()=>{
  expect(monthsAgo(3,+new Date('2027-05-31T06:00:00Z'))).toBe('2027-02-28');expect(monthsAgo(12,+new Date('2028-02-29T06:00:00Z'))).toBe('2027-02-28');
  expect(monthsAgo(6,+new Date('2026-12-22T20:00:00Z'))).toBe('2026-06-23');expect(monthsAgo(0,+new Date('2026-12-22T10:00:00Z'))).toBe('2026-12-22');
 });
});
describe('The Excel file',()=>{
 it('keeps every cell as text and escapes what a person typed',()=>{
  const file=sheetFile('Обращения: 1/2',['Имя','Телефон'],[['=1+1 <b>&"','+7 700'],['Тест\u0000\u0008','x']],[20,20]);
  expect(file.subarray(0,4).toString('latin1')).toBe('PK\u0003\u0004');
  const at=file.lastIndexOf(Buffer.from('PK\u0003\u0004','latin1')),name=file.readUInt16LE(at+26),size=file.readUInt32LE(at+18);
  const sheet=inflateRawSync(file.subarray(at+30+name,at+30+name+size)).toString();
  expect(sheet).toContain('>=1+1 &lt;b&gt;&amp;&quot;<');expect(sheet).toContain('>+7 700<');expect(sheet).toContain('>Тест<');expect(sheet).not.toMatch(/<f>|<v>/);
 });
});
