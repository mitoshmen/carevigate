/** Provider-neutral contract. An adapter must use official provider documentation. */
export type TravelMode = 'walking' | 'driving' | 'transit';
export type RoutePoint = { latitude: number; longitude: number };
export type OutdoorRouteRequest = {
  origin: RoutePoint;
  destination: RoutePoint;
  mode: TravelMode;
};
export type OutdoorRoute = {
  provider: string;
  distanceMeters: number;
  durationSeconds: number;
  geometry: RoutePoint[];
  instructions: { text: string; distanceMeters: number }[];
};
export interface OutdoorRoutingProvider {
  readonly name: string;
  route(request: OutdoorRouteRequest, signal?: AbortSignal): Promise<OutdoorRoute>;
}
export function validOutdoorRequest(value: OutdoorRouteRequest): boolean {
  const point = (p: RoutePoint) => !!p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180;
  return !!value && point(value.origin) && point(value.destination) && ['walking','driving','transit'].includes(value.mode);
}
