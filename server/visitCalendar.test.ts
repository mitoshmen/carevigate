import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const window:any={};
vm.runInNewContext(readFileSync('demo/visit-planner.js','utf8'),{window,TextEncoder,document:{addEventListener(){},querySelector(){return null;},getElementById(){return {};}},MutationObserver:class{observe(){}},Date});
const api=window.DentalVisitCalendar;
const visit={id:'confirmed-visit-1',status:'confirmed',clinicName:'Клиника',clinicAddress:'Алматы, улица 1',confirmedDate:'2026-11-20',confirmedTime:'10:30'};
describe('Patient calendar export',()=>{
 it('exports only selected supported relative reminder alarms',()=>{
  const text=api.create({...visit,reminderMinutes:api.reminders('both')});expect(text.match(/BEGIN:VALARM/g)).toHaveLength(2);expect(text).toContain('TRIGGER:-PT60M');expect(text).toContain('TRIGGER:-PT1440M');expect(text).toContain('ACTION:DISPLAY');expect(api.create({...visit,reminderMinutes:api.reminders('none')})).not.toContain('VALARM');expect(()=>api.create({...visit,reminderMinutes:[1]})).toThrow();
 });

 it('uses the confirmed Almaty time, without inventing duration or reminders',()=>{
  const text=api.create(visit);expect(text).toContain('DTSTART:20261120T053000Z');expect(text).toContain('UID:visit-confirmed-visit-1@dentalx-ai');expect(text).not.toContain('DTEND:');expect(text).not.toContain('BEGIN:VALARM');expect(text.endsWith('\r\n')).toBe(true);
 });
 it('refuses requested, cancelled and invalid appointments',()=>{
  for(const values of [{status:'requested'},{status:'cancelled'},{confirmedDate:'2026-02-31'},{confirmedTime:'25:00'},{id:'x\r\nATTENDEE:evil'}])expect(()=>api.create({...visit,...values})).toThrow();
 });
 it('escapes calendar property injection and folds Cyrillic by UTF-8 octets',()=>{
  const text=api.create({...visit,clinicName:'Клиника\r\nATTENDEE:mailto:test@example.com '+'К'.repeat(70),clinicAddress:'Улица, 1; вход 2'});expect(text).not.toContain('\r\nATTENDEE:');for(const line of text.split('\r\n'))expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);expect(text).toContain('Улица\\, 1\\; вход 2');
 });
 it('does not export patient contact details or complaint text',()=>{
  const text=api.create({...visit,name:'PRIVATE-PATIENT',phone:'PRIVATE-PHONE',note:'PRIVATE-COMPLAINT'});expect(text).not.toContain('PRIVATE-');expect(api.questions(visit)).toContain('полная стоимость');expect(api.questions(visit)).toContain('формат визита');
 });
});
