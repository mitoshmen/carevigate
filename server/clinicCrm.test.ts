import {describe,it,expect} from 'vitest';
import {crmStage,crmDueDate,caseInput,taskInput} from './clinicCrm';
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
