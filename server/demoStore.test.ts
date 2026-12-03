import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const source=fs.readFileSync(path.resolve('demo/store.js'),'utf8');
function setup(options:{raw?:string,denyRead?:boolean,denyWrite?:boolean,denyDelete?:boolean}={}){
 const values=new Map<string,string>();if(options.raw!==undefined)values.set('dentalx_demo_v1',options.raw);
 const localStorage={getItem:(key:string)=>{if(options.denyRead)throw new Error('Storage disabled');return values.get(key)??null;},setItem:(key:string,value:string)=>{if(options.denyWrite)throw new Error('Quota exceeded');values.set(key,value);},removeItem:(key:string)=>{if(options.denyDelete)throw new Error('Storage disabled');values.delete(key);}};
 const window:{DentalDemoStore?:any,matchMedia:()=>{matches:boolean}}={matchMedia:()=>({matches:false})};
 vm.runInNewContext(source,{window,localStorage});return{store:window.DentalDemoStore,values};
}
describe('offline demo persistence boundaries',()=>{
 it('persists and restores a valid doctor-reviewed plan without dropping checklist or questions',()=>{
  const {store}=setup();const state=store.fresh();state.profile='doctor';state.cases=store.seed();state.activeCaseId=state.cases[0].id;
  state.cases[0].reviewed=true;state.cases[0].notes='Учебная заметка';state.cases[0].questions=['Что обсудить на визите?'];state.cases[0].checklist[0]=true;
  expect(store.save(state)).toBe(true);const loaded=store.load();expect(loaded.cases[0].notes).toBe('Учебная заметка');expect(loaded.cases[0].reviewed).toBe(true);expect(loaded.cases[0].checklist[0]).toBe(true);expect(loaded.cases[0].questions).toHaveLength(1);
 });
 it('does not silently overwrite corrupted stored data',()=>{
  const {store,values}=setup({raw:'broken JSON'});expect(store.load().profile).toBe(null);expect(store.status().mode).toBe('corrupt');expect(store.save(store.fresh())).toBe(false);expect(values.get(store.KEY)).toBe('broken JSON');
  expect(store.clear()).toBe(true);expect(store.save(store.fresh())).toBe(true);
 });
 it('treats structurally invalid stored profiles as corrupt',()=>{
  const initial=setup().store.fresh();initial.profile='administrator';const {store}=setup({raw:JSON.stringify(initial)});expect(store.load().profile).toBe(null);expect(store.status().mode).toBe('corrupt');
 });
 it('falls back without claiming persistent saving when storage is denied',()=>{
  const {store}=setup({denyRead:true,denyWrite:true});const state=store.load();expect(state.version).toBe(5);expect(store.status().mode).toBe('memory');expect(store.save(state)).toBe(false);
 });
 it('detects storage quota exhaustion after a successful load',()=>{
  const {store}=setup({denyWrite:true});expect(store.load().version).toBe(5);expect(store.save(store.fresh())).toBe(false);expect(store.status().mode).toBe('memory');
 });
 it('deletion removes only the demo namespace and reports a denied deletion',()=>{
  const {store,values}=setup();values.set('other-site-data','keep');store.save(store.fresh());expect(store.clear()).toBe(true);expect(values.has(store.KEY)).toBe(false);expect(values.get('other-site-data')).toBe('keep');
  const denied=setup({denyDelete:true});expect(denied.store.clear()).toBe(false);expect(denied.store.status().issue).toBe('delete');
 });
 it('rejects impossible dates, dangling case IDs, duplicate cases and invalid annotations',()=>{
  const {store}=setup();const state=store.fresh();state.cases=store.seed();state.activeCaseId='DX-999';expect(store.valid(state)).toBe(false);state.activeCaseId=null;
  state.cases.push(state.cases[0]);expect(store.valid(state)).toBe(false);state.cases.pop();
  state.cases[0].appointment='2026-02-31';expect(store.valid(state)).toBe(false);state.cases[0].appointment='2028-02-29';expect(store.valid(state)).toBe(true);
  state.cases[0].annotations=[{x:NaN,y:0.5,label:'bad'}];expect(store.valid(state)).toBe(false);
 });
});


describe('demo profiles and version-one migration',()=>{
 it('upgrades existing plans without changing saved notes, role, language or theme',()=>{
  const initial=setup().store;const old=initial.fresh();old.version=1;delete old.userProfiles;old.profile='doctor';old.lang='kk';old.theme='light';old.cases=initial.seed();old.activeCaseId='DX-001';old.cases[0].notes='Existing note';
  const raw=JSON.stringify(old);const {store,values}=setup({raw});const upgraded=store.load();expect(upgraded.version).toBe(5);expect(upgraded.cases[0].notes).toBe('Existing note');expect(upgraded.profile).toBe('doctor');expect(upgraded.lang).toBe('kk');expect(upgraded.theme).toBe('light');expect(upgraded.userProfiles.doctor.name).toBe('');expect(values.get(store.KEY)).toBe(raw);expect(store.save(upgraded)).toBe(true);expect(JSON.parse(values.get(store.KEY)!).version).toBe(5);
 });
 it('persists two independent role profiles',()=>{
  const {store}=setup();const state=store.fresh();state.userProfiles.doctor.name='Doctor alias';state.userProfiles.doctor.organization='Demo clinic';state.userProfiles.doctor.avatar='violet';state.userProfiles.patient.name='Patient alias';state.userProfiles.patient.goal='Prepare questions';expect(store.save(state)).toBe(true);const loaded=store.load();expect(loaded.userProfiles.doctor.name).toBe('Doctor alias');expect(loaded.userProfiles.patient.name).toBe('Patient alias');expect(loaded.userProfiles.patient.organization).toBe('');expect(loaded.userProfiles.doctor.goal).toBe('');
 });
 it('rejects corrupted or oversized profiles rather than silently resetting them',()=>{
  const initial=setup().store;const bad=initial.fresh();bad.userProfiles.patient.name='x'.repeat(41);const raw=JSON.stringify(bad);const {store,values}=setup({raw});expect(store.load().profile).toBe(null);expect(store.status().mode).toBe('corrupt');expect(values.get(store.KEY)).toBe(raw);
  const state=initial.fresh();state.userProfiles.doctor.avatar='url(javascript:bad)';expect(initial.valid(state)).toBe(false);state.userProfiles.doctor=initial.profileDefaults();state.userProfiles.doctor.city='bad\ncity';expect(initial.valid(state)).toBe(false);
 });
 it('supports profile navigation and clears profile fields with all demo data',()=>{
  const {store,values}=setup();const state=store.fresh();state.profile='patient';state.route='profile';state.userProfiles.patient.name='Demo alias';expect(store.save(state)).toBe(true);expect(store.load().route).toBe('profile');expect(store.clear()).toBe(true);expect(values.get(store.KEY)).toBeUndefined();expect(store.load().userProfiles.patient.name).toBe('');
 });
});

describe('profile photo migration and bounds',()=>{
 const jpeg='data:image/jpeg;base64,/9j/2Q==';
 it('upgrades version-two profiles while preserving preferences, avatar and case data',()=>{
  const initial=setup().store;const old=initial.fresh();old.version=2;
  delete old.userProfiles.doctor.photo;delete old.userProfiles.patient.photo;
  old.profile='patient';old.route='profile';old.lang='en';old.theme='light';
  old.userProfiles.patient.name='Saved alias';old.userProfiles.patient.avatar='amber';old.userProfiles.patient.goal='Existing goal';
  old.cases=initial.seed();old.patientCaseId='DX-002';old.activeCaseId='DX-002';old.cases[1].questions=['Keep question'];
  const raw=JSON.stringify(old);const {store,values}=setup({raw});const upgraded=store.load();
  expect(upgraded.version).toBe(5);expect(upgraded.userProfiles.patient).toEqual({...old.userProfiles.patient,photo:''});
  expect(upgraded.lang).toBe('en');expect(upgraded.theme).toBe('light');expect(upgraded.cases[1].questions).toEqual(['Keep question']);
  expect(values.get(store.KEY)).toBe(raw);expect(store.save(upgraded)).toBe(true);
 });
 it('permits only bounded embedded JPEGs and never remote URLs, SVGs or markup',()=>{
  const {store}=setup();expect(store.validPhoto('')).toBe(true);expect(store.validPhoto(jpeg)).toBe(true);
  for(const value of [null,{},'https://example.com/photo.jpg','javascript:alert(1)','data:image/svg+xml;base64,PHN2Zz4=','data:image/jpeg;base64,not-jpeg','data:image/jpeg;base64,/9j/\" onerror=alert(1)',jpeg+'x', 'data:image/jpeg;base64,/9j/'+ 'A'.repeat(120000)])expect(store.validPhoto(value)).toBe(false);
 });
 it('keeps role photos separate and deletes them with the local demo data',()=>{
  const {store,values}=setup();const state=store.fresh();state.profile='doctor';state.route='dentists';state.userProfiles.doctor.photo=jpeg;
  expect(store.save(state)).toBe(true);expect(store.load().userProfiles.doctor.photo).toBe(jpeg);expect(store.load().userProfiles.patient.photo).toBe('');
  expect(store.clear()).toBe(true);expect(values.get(store.KEY)).toBeUndefined();expect(store.load().userProfiles.doctor.photo).toBe('');
 });
 it('preserves malformed stored photo data for explicit recovery instead of overwriting other profiles',()=>{
  const initial=setup().store;const state=initial.fresh();state.userProfiles.patient.photo='https://tracking.invalid/pixel.jpg';
  const raw=JSON.stringify(state);const {store,values}=setup({raw});store.load();expect(store.status().mode).toBe('corrupt');expect(store.save(store.fresh())).toBe(false);expect(values.get(store.KEY)).toBe(raw);
 });
});

describe('demo plan metadata without payment data',()=>{
 it('upgrades version-three profiles while preserving photos, plans and preferences',()=>{
  const source=setup().store;const old=source.fresh();old.version=3;delete old.billing;
  old.profile='doctor';old.route='profile';old.lang='kk';old.theme='light';old.userProfiles.doctor.name='Existing profile';old.userProfiles.doctor.photo='data:image/jpeg;base64,/9j/2Q==';old.cases=source.seed();old.activeCaseId='DX-001';old.cases[0].notes='Existing plan';
  const raw=JSON.stringify(old);const {store,values}=setup({raw});const next=store.load();
  expect(next.version).toBe(5);expect(next.billing).toEqual({doctor:{plan:null},patient:{plan:'patient'}});expect(next.userProfiles).toEqual(old.userProfiles);expect(next.cases).toEqual(old.cases);expect(next.lang).toBe('kk');expect(next.theme).toBe('light');expect(values.get(store.KEY)).toBe(raw);
 });
 it('persists only a demo plan identifier and supports registration before choosing a role',()=>{
  const {store,values}=setup();const state=store.fresh();state.route='billing';state.billing.doctor.plan='clinic';expect(store.save(state)).toBe(true);const next=store.load();expect(next.profile).toBe(null);expect(next.route).toBe('billing');expect(next.billing).toEqual({doctor:{plan:'clinic'},patient:{plan:'patient'}});expect(Object.keys(JSON.parse(values.get(store.KEY)!).billing.doctor)).toEqual(['plan']);
 });
 it('rejects card fields or provider identifiers anywhere in the billing subtree',()=>{
  const {store}=setup();for(const field of ['pan','number','cvc','cvv','expiry','cardholder','paymentMethod','token','last4']){
   const billing=store.billingDefaults();billing.doctor.plan='doctor';billing.doctor[field]='forbidden';expect(store.validBilling(billing)).toBe(false);
   const root=store.billingDefaults();root[field]='forbidden';expect(store.validBilling(root)).toBe(false);
  }
  for(const plan of ['patient','premium',false,123,{},[]]){const b=store.billingDefaults();b.doctor.plan=plan;expect(store.validBilling(b)).toBe(false);}
  const b=store.billingDefaults();b.patient.plan='doctor';expect(store.validBilling(b)).toBe(false);
 });
 it('does not overwrite malformed billing metadata and resets the demo plan on deletion',()=>{
  const source=setup().store;const bad=source.fresh();bad.billing.doctor.number='not-a-card';const raw=JSON.stringify(bad);const {store,values}=setup({raw});store.load();expect(store.status().mode).toBe('corrupt');expect(store.save(store.fresh())).toBe(false);expect(values.get(store.KEY)).toBe(raw);store.clear();expect(store.load().billing.doctor.plan).toBe(null);
 });
});

describe('online account-local workspace isolation',()=>{
 it('does not inherit a legacy author profile, isolates accounts and restores each workspace',()=>{
  const values=new Map<string,string>();const localStorage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)};
  const window:any={matchMedia:()=>({matches:false})};vm.runInNewContext(source,{window,localStorage,location:{protocol:'https:'}});const store=window.DentalDemoStore;
  const legacy=store.fresh();legacy.userProfiles.patient.name='Legacy author';values.set(store.KEY,JSON.stringify(legacy));
  expect(store.load().userProfiles.patient.name).toBe('');
  store.scope('account-A');const a=store.fresh();a.userProfiles.patient.name='Anna';store.save(a);
  store.scope('account-B');expect(store.load().userProfiles.patient.name).toBe('');const b=store.fresh();b.userProfiles.patient.name='Aizhan';store.save(b);
  store.scope('account-A');expect(store.load().userProfiles.patient.name).toBe('Anna');
  store.scope(null);expect(store.load().userProfiles.patient.name).toBe('');
  expect(values.has(store.KEY+':account:account-A')).toBe(true);expect(values.has(store.KEY+':account:account-B')).toBe(true);
 });
});
