export type HospitalNode = {
  id: string;
  label: string;
  floor: number;
  x: number;
  y: number;
  kind: "entrance" | "reception" | "room" | "lift" | "stairs" | "corridor";
};
export type HospitalEdge = {
  from: string;
  to: string;
  meters: number;
  stairs: boolean;
  closed?: boolean;
};
export type HospitalArea = {floor:number;x:number;y:number;w:number;h:number;label:string;tone:"mint"|"blue"|"lavender"|"neutral";door?:number};
export type HospitalMap = { nodes: HospitalNode[]; edges: HospitalEdge[]; areas?:HospitalArea[];zones?:{floor:number;label:string;tone:"mint"|"blue"|"lavender"|"neutral";points:[number,number][]}[] };

export const preparationItems = [
  "documents",
  "referral",
  "medications",
  "questions",
  "arrival",
] as const;
export type VisitSummary = {
  id: string;
  status: string;
  confirmedDate?: string | null;
  confirmedTime?: string | null;
  requestedDate: string;
  requestedTime: string;
};
export function checkInWindow(
  a: VisitSummary,
  before = 60,
  after = 120,
  now = Date.now()
) {
  const visit = visitMoment(a),
    day = a.confirmedDate;
  if (a.status !== "confirmed" || !day || !Number.isFinite(visit))
    return { state: "unconfirmed", opensAt: NaN, closesAt: NaN } as const;
  const dayStart = Date.parse(day + "T00:00:00+05:00"),
    dayEnd = dayStart + 86400000 - 1;
  const opensAt = Math.max(dayStart, visit - before * 60000),
    closesAt = Math.min(dayEnd, visit + after * 60000);
  return {
    state: now < opensAt ? "early" : now > closesAt ? "late" : "open",
    opensAt,
    closesAt,
  } as const;
}
export function visitMoment(a: VisitSummary) {
  const confirmed = a.status === "confirmed" || a.status === "completed";
  const date = confirmed ? a.confirmedDate : a.requestedDate,
    time = confirmed ? a.confirmedTime : a.requestedTime;
  return date && time ? Date.parse(date + "T" + time + ":00+05:00") : NaN;
}
export function nextVisit<T extends VisitSummary>(
  visits: T[],
  now = Date.now()
) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Almaty",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
  const active = visits.filter(
    a =>
      ["requested", "confirmed"].includes(a.status) &&
      Number.isFinite(visitMoment(a)) &&
      (a.status === "confirmed" ? a.confirmedDate! : a.requestedDate) >= today
  );
  return (
    active.sort(
      (a, b) =>
        Number(b.status === "confirmed") - Number(a.status === "confirmed") ||
        visitMoment(a) - visitMoment(b) ||
        a.id.localeCompare(b.id)
    )[0] || null
  );
}

/** Walking distance over a hospital-approved graph, never a GPS location estimate. */
export function findHospitalRoute(
  map: HospitalMap,
  from: string,
  to: string,
  stepFree = false
) {
  const nodes = new Map(map.nodes.map(n => [n.id, n]));
  if (!nodes.has(from) || !nodes.has(to)) return null;
  const distance = new Map<string, number>([[from, 0]]),
    previous = new Map<string, string>();
  const remaining = new Set(nodes.keys());
  while (remaining.size) {
    let current: string | undefined,
      best = Infinity;
    for (const id of remaining)
      if ((distance.get(id) ?? Infinity) < best) {
        best = distance.get(id)!;
        current = id;
      }
    if (current === undefined) break;
    if (current === to) {
      const ids = [to];
      while (ids[0] !== from) ids.unshift(previous.get(ids[0])!);
      return { nodes: ids.map(id => nodes.get(id)!), meters: Math.round(best) };
    }
    remaining.delete(current);
    for (const e of map.edges) {
      if (e.closed) continue;
      const next =
        e.from === current ? e.to : e.to === current ? e.from : undefined;
      if (
        !next ||
        !remaining.has(next) ||
        !Number.isFinite(e.meters) ||
        e.meters <= 0
      )
        continue;
      if (
        stepFree &&
        (e.stairs ||
          nodes.get(next)?.kind === "stairs" ||
          nodes.get(current)?.kind === "stairs")
      )
        continue;
      const candidate = best + e.meters;
      if (candidate < (distance.get(next) ?? Infinity)) {
        distance.set(next, candidate);
        previous.set(next, current);
      }
    }
  }
  return null;
}

export function queueAhead<
  T extends {
    id: string;
    status: string;
    priority: number;
    visitTime: string;
    createdAt: Date | string;
  },
>(rows: T[], id: string) {
  const active = rows
    .filter(q => q.status === "waiting" || q.status === "called")
    .sort(
      (a, b) =>
        Number(b.status === "called") - Number(a.status === "called") ||
        b.priority - a.priority ||
        a.visitTime.localeCompare(b.visitTime) ||
        +new Date(a.createdAt) - +new Date(b.createdAt) ||
        a.id.localeCompare(b.id)
    );
  return { active, ahead: active.findIndex(q => q.id === id) };
}
