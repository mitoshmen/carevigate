import {describe,it,expect} from 'vitest';
import {parseClinicQuery,normalizeClinics} from './clinicFinder';
describe('Clinic finder provider boundary',()=>{
 it('requires a city or a coordinate pair and rejects arbitrary upstream parameters',()=>{
  expect(parseClinicQuery({city:'Алматы'}).success).toBe(true);
  for(const specialty of ['private','diagnostic','pediatric','hospitals','polyclinic','medical','oncology','general'])expect(parseClinicQuery({city:'Алматы',specialty}).success).toBe(true);
  expect(parseClinicQuery({city:'Алматы',specialty:'injected'}).success).toBe(false);
  expect(parseClinicQuery({lat:'43.2',lon:'76.9'}).success).toBe(true);
  for(const q of [{},{lat:'43.2'},{lat:'NaN',lon:'1'},{city:'Алматы',url:'https://other.example'},{city:'Алматы',key:'injected'}])expect(parseClinicQuery(q).success).toBe(false);
 });
 it('keeps only usable real provider records and valid coordinates',()=>{
  expect(normalizeClinics({result:{items:[{id:'123',name:'Clinic',point:{lat:999,lon:76}},{id:'https://evil',name:'Fake'}]}})).toEqual([{id:'123',name:'Clinic',address:'',lat:null,lon:76}]);
  expect(normalizeClinics(null)).toEqual([]);expect(normalizeClinics({result:{items:[null,123]}})).toEqual([]);
 });
});
