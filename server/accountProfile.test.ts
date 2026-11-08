import {describe,it,expect} from 'vitest';
import {parseAccountProfile} from './socialAuth';
describe('Account onboarding fields',()=>{
 it('accepts patient/doctor preferences with a normalized personal name',()=>{expect(parseAccountProfile({name:'  Анна  ',role:'patient',language:'ru'})).toEqual({name:'Анна',role:'patient',language:'ru'});expect(parseAccountProfile({name:'Айжан',role:'doctor',language:'kk'})).not.toBeNull();});
 it('rejects admin claims, unknown fields, control characters and invalid names',()=>{for(const body of [{name:'Name',role:'admin',language:'ru'},{name:'Name',role:'patient',language:'ru',admin:true},{name:'  ',role:'patient',language:'ru'},{name:'a'.repeat(81),role:'patient',language:'en'},{name:'a\nb',role:'patient',language:'en'}])expect(parseAccountProfile(body)).toBeNull();});
});
