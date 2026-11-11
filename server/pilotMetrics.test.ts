import {describe,it,expect} from 'vitest';import {pilotMetrics} from './pilotMetrics';
describe('pilot report denominators',()=>{
 it('does not invent rates without bookings',()=>{const p=pilotMetrics([]);expect(p.total).toBe(0);expect(p.acceptedShare).toBeNull();expect(p.completedShare).toBeNull();});
 it('counts completed once and discloses current-status basis',()=>{const p=pilotMetrics([{status:'requested',value:2},{status:'confirmed',value:3},{status:'completed',value:4},{status:'cancelled',value:1}]);expect(p.total).toBe(10);expect(p.accepted).toBe(7);expect(p.acceptedShare).toBe(70);expect(p.completedShare).toBe(40);expect(p.cancelledShare).toBe(10);expect(p.basis).toBe('current_booking_status');});
});
