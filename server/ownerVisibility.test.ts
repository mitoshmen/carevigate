import {describe,it,expect} from 'vitest';
import {ownerPanelVisible} from './ownerVisibility';
describe('owner entry visibility',()=>{
 it('requires a verified matching Google identity',()=>{
  expect(ownerPanelVisible([{provider:'google',email:' Owner@Example.test ',emailVerified:true}],'owner@example.test')).toBe(true);
  expect(ownerPanelVisible([{provider:'google',email:'other@example.test',emailVerified:true}],'owner@example.test')).toBe(false);
  expect(ownerPanelVisible([{provider:'google',email:'owner@example.test',emailVerified:false}],'owner@example.test')).toBe(false);
  expect(ownerPanelVisible([{provider:'telegram',email:'owner@example.test',emailVerified:true}],'owner@example.test')).toBe(false);
 });
 it('fails closed for missing identity or configuration',()=>{
  expect(ownerPanelVisible([],'owner@example.test')).toBe(false);
  expect(ownerPanelVisible([{provider:'google',email:'owner@example.test',emailVerified:true}],'')).toBe(false);
 });
});
