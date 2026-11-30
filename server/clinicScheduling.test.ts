import {describe,it,expect} from 'vitest';
import {scheduleInput,validateProviderTime,scheduleAssignment,attendanceToken,attendanceCurrent,overlaps,visitInterval} from './clinicScheduling';
const provider='123e4567-e89b-42d3-a456-426614174001',service='123e4567-e89b-42d3-a456-426614174002';
const config=()=>({providers:[{id:provider,name:'Врач',active:true,days:[1,2,3,4,5],start:'09:00',end:'18:00',breakStart:'13:00',breakEnd:'14:00'}],services:[{id:service,name:'Приём',active:true,durationMinutes:45}]});
const a={id:'visit',clinicId:'clinic',status:'requested'};
function database(rows:any[]){const chain:any={from:()=>chain,where:()=>chain,for:()=>Promise.resolve(rows)};return {select:()=>chain};}
describe('Clinic schedule intervals and patient attendance',()=>{
 it('validates shifts and rejects partial breaks, duplicate identifiers and inverted shifts',()=>{
  expect(scheduleInput.safeParse(config()).success).toBe(true);
  const c=config();c.providers[0].end='08:00';expect(scheduleInput.safeParse(c).success).toBe(false);
  const b=config();b.providers[0].breakEnd=null as any;expect(scheduleInput.safeParse(b).success).toBe(false);
  const d=config();d.providers.push(d.providers[0]);expect(scheduleInput.safeParse(d).success).toBe(false);
 });
 it('permits adjacent intervals but not overlaps',()=>{
  expect(overlaps(visitInterval('10:00',45),visitInterval('10:45',30))).toBe(false);
  expect(overlaps(visitInterval('10:00',45),visitInterval('10:30',30))).toBe(true);
 });
 it('checks full visit duration, weekday, shift end and lunch break',()=>{
  expect(()=>validateProviderTime(config(),provider,'2026-12-01','10:00',45)).not.toThrow();
  for(const [date,time]of [['2026-12-06','10:00'],['2026-12-01','12:30'],['2026-12-01','17:30']])
   expect(()=>validateProviderTime(config(),provider,date,time,45)).toThrow();
 });
 it('blocks same-provider and unassigned legacy conflicts, but permits a different provider',async()=>{
  const row={providerKey:provider,time:'10:15',duration:30};
  await expect(scheduleAssignment(database([row]),a,'2026-12-01','10:00',config(),{providerId:provider,serviceId:service})).rejects.toThrow('уже есть');
  await expect(scheduleAssignment(database([{...row,providerKey:null}]),a,'2026-12-01','10:00',config(),{providerId:provider,serviceId:service})).rejects.toThrow();
  const result=await scheduleAssignment(database([{...row,providerKey:'another'}]),a,'2026-12-01','10:00',config(),{providerId:provider,serviceId:service});
  expect(result.durationMinutes).toBe(45);expect(result.slotKey).toHaveLength(64);
 });
 it('keeps booked duration after a service duration change and requires explicit valid assignments',async()=>{
  const result=await scheduleAssignment(database([]),{...a,status:'confirmed',providerKey:provider,serviceKey:service,durationMinutes:30},'2026-12-01','10:00',config());expect(result.durationMinutes).toBe(30);
  await expect(scheduleAssignment(database([]),a,'2026-12-01','10:00',config())).rejects.toThrow('Выберите врача');
  await expect(scheduleAssignment(database([]),a,'2026-12-01','10:00',null,{providerId:provider})).rejects.toThrow();
 });
 it('invalidates attendance on cancellation, reassignment or reschedule, not irrelevant updates',()=>{
  const v={...a,status:'confirmed',confirmedDate:'2026-12-01',confirmedTime:'10:00',providerKey:provider,durationMinutes:45};
  const token=attendanceToken(v);expect(token).toHaveLength(64);expect(attendanceCurrent({...v,updatedAt:new Date()},token)).toBe(true);
  expect(attendanceCurrent({...v,confirmedTime:'11:00'},token)).toBe(false);expect(attendanceCurrent({...v,status:'cancelled'},token)).toBe(false);expect(attendanceCurrent({...v,providerKey:'another'},token)).toBe(false);
 });
});
