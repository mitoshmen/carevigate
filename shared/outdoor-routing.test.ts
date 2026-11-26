import {it,expect} from 'vitest';
import {validOutdoorRequest} from './outdoor-routing';
it('accepts supported travel modes and rejects invalid geographic coordinates',()=>{
 const request={origin:{latitude:43.25,longitude:76.95},destination:{latitude:43.23,longitude:76.8},mode:'walking' as const};
 expect(validOutdoorRequest(request)).toBe(true);
 expect(validOutdoorRequest({...request,mode:'transit'})).toBe(true);
 expect(validOutdoorRequest({...request,origin:{latitude:NaN,longitude:76}})).toBe(false);
 expect(validOutdoorRequest({...request,destination:{latitude:43,longitude:181}})).toBe(false);
});
