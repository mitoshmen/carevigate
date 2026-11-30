import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import {
  findHospitalRoute,
  queueAhead,
  type HospitalMap,
} from "../shared/hospital-routing";
const mocks = vi.hoisted(() => ({
  db: vi.fn(),
  session: vi.fn(),
  staff: vi.fn(),
}));
vi.mock("./db", () => ({ getDb: mocks.db }));
vi.mock("./socialAuth", () => ({
  getSession: mocks.session,
  requireSameOrigin: (r: any, s: any, n: any) =>
    r.headers.origin === r.app.locals.origin
      ? n()
      : s.status(403).json({ error: "origin" }),
}));
vi.mock("./clinicalWorkflow", () => ({ verifiedStaff: mocks.staff }));
import {
  registerHospitalRoutes,
  registerHospitalOwner,
  hospitalInput,
  hospitalMapInput,
  canMoveQueue,
} from "./hospital";
const clinic = "123e4567-e89b-42d3-a456-426614174001",
  appointment = "123e4567-e89b-42d3-a456-426614174002";
const map: HospitalMap = {
  nodes: [
    { id: "a", label: "Вход", floor: 1, x: 10, y: 50, kind: "entrance" },
    { id: "s1", label: "Лестница 1", floor: 1, x: 20, y: 50, kind: "stairs" },
    { id: "s2", label: "Лестница 2", floor: 2, x: 20, y: 50, kind: "stairs" },
    { id: "l1", label: "Лифт 1", floor: 1, x: 80, y: 50, kind: "lift" },
    { id: "l2", label: "Лифт 2", floor: 2, x: 80, y: 50, kind: "lift" },
    { id: "b", label: "Кабинет", floor: 2, x: 30, y: 50, kind: "room" },
  ],
  edges: [
    { from: "a", to: "s1", meters: 5, stairs: true },
    { from: "s1", to: "s2", meters: 5, stairs: true },
    { from: "s2", to: "b", meters: 5, stairs: true },
    { from: "a", to: "l1", meters: 20, stairs: false },
    { from: "l1", to: "l2", meters: 5, stairs: false },
    { from: "l2", to: "b", meters: 20, stairs: false },
  ],
};
describe("hospital routing and queue policy", () => {
  it("accepts checked room geometry and rejects out-of-bounds areas and invalid doors",()=>{
    const area={floor:1,x:5,y:5,w:30,h:30,label:"Кабинет",tone:"mint" as const,door:20};
    expect(hospitalMapInput.safeParse({...map,areas:[area]}).success).toBe(true);
    expect(hospitalMapInput.safeParse({...map,areas:[{...area,x:95}]}).success).toBe(false);
    expect(hospitalMapInput.safeParse({...map,areas:[{...area,floor:99}]}).success).toBe(false);
    expect(hospitalMapInput.safeParse({...map,areas:[{...area,door:0}]}).success).toBe(false);
  });

  it("finds the shorter stairs path and the longer step-free lift route", () => {
    expect(findHospitalRoute(map, "a", "b")?.meters).toBe(15);
    expect(
      findHospitalRoute(map, "a", "b", true)?.nodes.map(n => n.id)
    ).toEqual(["a", "l1", "l2", "b"]);
  });
  it("does not invent a path when no accessible connection exists", () => {
    expect(
      findHospitalRoute(
        { ...map, edges: map.edges.filter(e => e.from !== "l1") },
        "a",
        "b",
        true
      )
    ).toBeNull();
    expect(findHospitalRoute(map, "missing", "b")).toBeNull();
    expect(findHospitalRoute(map, "a", "a")?.meters).toBe(0);
  });
  it("rejects unverified publication, duplicate points, missing endpoints and shortcuts between floors", () => {
    expect(
      hospitalInput.safeParse({
        kind: "oncology",
        queueEnabled: true,
        published: true,
        map,
        verifiedByStaff: false,
      }).success
    ).toBe(false);
    expect(
      hospitalMapInput.safeParse({
        ...map,
        nodes: [...map.nodes, map.nodes[0]],
      }).success
    ).toBe(false);
    expect(
      hospitalMapInput.safeParse({
        ...map,
        edges: [{ from: "a", to: "b", meters: 10, stairs: false }],
      }).success
    ).toBe(false);
    expect(
      hospitalMapInput.safeParse({
        ...map,
        edges: [{ from: "a", to: "missing", meters: 10, stairs: false }],
      }).success
    ).toBe(false);
    expect(hospitalMapInput.safeParse(map).success).toBe(true);
  });
  it("validates departmental polygons and requires queue before remote tickets",()=>{
    const zone={floor:1,label:'Приём',tone:'blue',points:[[5,5],[40,5],[40,40],[5,40]]};
    expect(hospitalMapInput.safeParse({...map,zones:[zone]}).success).toBe(true);
    expect(hospitalMapInput.safeParse({...map,zones:[{...zone,floor:99}]}).success).toBe(false);
    expect(hospitalMapInput.safeParse({...map,zones:[{...zone,points:[[0,0],[110,0],[0,20]]}]}).success).toBe(false);
    expect(hospitalInput.safeParse({kind:'clinic',queueEnabled:false,remoteQueueEnabled:true,published:false,map:null,verifiedByStaff:false}).success).toBe(false);
  });
  it("never labels a stairs endpoint as step-free", () => {
    const altered = structuredClone(map);
    altered.edges[0].stairs = false;
    expect(hospitalMapInput.safeParse(altered).success).toBe(false);
  });
  it("sorts called tickets first, then staff priority, appointment time and arrival", () => {
    const rows = [
      {
        id: "a",
        status: "waiting",
        priority: 0,
        visitTime: "09:00",
        createdAt: "2026-11-25T02:00Z",
      },
      {
        id: "b",
        status: "waiting",
        priority: 2,
        visitTime: "10:00",
        createdAt: "2026-11-25T02:01Z",
      },
      {
        id: "c",
        status: "called",
        priority: 0,
        visitTime: "11:00",
        createdAt: "2026-11-25T02:02Z",
      },
      {
        id: "d",
        status: "completed",
        priority: 5,
        visitTime: "08:00",
        createdAt: "2026-11-25T01:00Z",
      },
    ];
    expect(queueAhead(rows, "a").ahead).toBe(2);
    expect(queueAhead(rows, "d").ahead).toBe(-1);
  });
  it("cannot reopen terminal tickets or complete a ticket before calling", () => {
    expect(canMoveQueue("waiting", "completed")).toBe(false);
    expect(canMoveQueue("called", "completed")).toBe(true);
    for (const s of ["completed", "cancelled", "skipped"])
      expect(canMoveQueue(s, "called")).toBe(false);
  });
});
describe("hospital API access and appointment lifecycle", () => {
  let server: Server,
    origin: string,
    reads: any[][],
    conditions: any[],
    writes: any[],
    updates: any[];
  function database() {
    const d: any = {
      select: () => {
        const rows = reads.shift() || [];
        const chain: any = {
          from: () => chain,
          innerJoin: () => chain,
          where: (x: any) => {
            conditions.push(x);
            return chain;
          },
          limit: () => chain,
          for: () => chain,
          then: (y: any, n: any) => Promise.resolve(rows).then(y, n),
        };
        return chain;
      },
      insert: () => ({
        values: (v: any) => {
          writes.push(v);
          return {
            then: (y: any, n: any) => Promise.resolve().then(y, n),
            onDuplicateKeyUpdate: () => Promise.resolve(),
          };
        },
      }),
      update: () => ({
        set: (v: any) => ({
          where: (x: any) => {
            updates.push(v);
            conditions.push(x);
            return Promise.resolve();
          },
        }),
      }),
    };
    d.transaction = (fn: any) => fn(d);
    return d;
  }
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-25T05:00:00Z"));
    reads = [];
    conditions = [];
    writes = [];
    updates = [];
    mocks.session.mockResolvedValue({ userId: "patient-A" });
    mocks.staff.mockResolvedValue(false);
    mocks.db.mockResolvedValue(database());
    const app = express();
    app.use(express.json());
    registerHospitalRoutes(app);
    registerHospitalOwner(
      app,
      r => r.headers["x-owner"] === "yes",
      (r, s) =>
        r.headers.origin === origin
          ? true
          : (s.status(403).json({ error: "origin" }), false)
    );
    server = createServer(app);
    await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
    origin = "http://127.0.0.1:" + (server.address() as any).port;
    app.locals.origin = origin;
  });
  afterEach(async () => {
    vi.useRealTimers();
    await new Promise<void>(r => server.close(() => r()));
  });
  const params = () =>
    conditions.map(x => new MySqlDialect().sqlToQuery(x).params);
  async function request(
    url: string,
    body?: any,
    headers: Record<string, string> = {},
    method?: string
  ) {
    const r = await fetch(origin + url, {
      method: method || (body ? "POST" : "GET"),
      headers: { origin, "Content-Type": "application/json", ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: r.status, body: await r.json() };
  }
  it("requires a session and never accepts a patient-supplied medical priority", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await request("/api/hospitals/my/queue")).status).toBe(401);
    mocks.session.mockResolvedValue({ userId: "patient-A" });
    expect(
      (
        await request("/api/hospitals/check-in", {
          appointmentId: appointment,
          consent: true,
          priority: 5,
        })
      ).status
    ).toBe(400);
    expect(writes).toEqual([]);
  });
  it("requires owner auth and origin checks for map updates", async () => {
    const v = {
      kind: "hospital",
      queueEnabled: true,
      published: true,
      map,
      verifiedByStaff: true,
    };
    expect(
      (await request("/api/owner/hospitals/" + clinic, v, {}, "PUT")).status
    ).toBe(401);
    expect(
      (
        await request(
          "/api/owner/hospitals/" + clinic,
          v,
          { "x-owner": "yes", origin: "https://evil.example" },
          "PUT"
        )
      ).status
    ).toBe(403);
    expect(writes).toEqual([]);
  });
  it("rejects another clinic staff member", async () => {
    expect(
      (await request("/api/hospitals/" + clinic + "/staff-queue")).status
    ).toBe(403);
    expect(
      (
        await request("/api/hospitals/" + clinic + "/queue/test/transition", {
          status: "called",
        })
      ).status
    ).toBe(403);
    expect(updates).toEqual([]);
  });
  it("rejects unconfirmed, past and foreign appointments", async () => {
    for (const a of [
      { id: appointment, status: "requested", confirmedDate: "2026-11-25" },
      { id: appointment, status: "confirmed", confirmedDate: "2026-11-24" },
      null,
    ]) {
      reads.push(a ? [a] : []);
      expect(
        (
          await request("/api/hospitals/check-in", {
            appointmentId: appointment,
            consent: true,
          })
        ).status
      ).toBe(409);
    }
    expect(writes).toEqual([]);
    expect(params().some(p => p.includes("patient-A"))).toBe(true);
  });
  it("creates one ticket and returns it on retry without a duplicate write", async () => {
    const a = {
      id: appointment,
      clinicId: clinic,
      status: "confirmed",
      confirmedDate: "2026-11-25",
      confirmedTime: "10:00",
    };
    reads.push([a], [{ id: clinic }], [{ queueEnabled: true }], []);
    const r = await request("/api/hospitals/check-in", {
      appointmentId: appointment,
      consent: true,
    });
    expect(r.status).toBe(200);
    expect(r.body.ticket.priority).toBe(0);
    expect(r.body.ticket.userId).toBe("patient-A");
    expect(writes).toHaveLength(1);
    reads.push(
      [a],
      [{ id: clinic }],
      [{ queueEnabled: true }],
      [r.body.ticket]
    );
    const again = await request("/api/hospitals/check-in", {
      appointmentId: appointment,
      consent: true,
    });
    expect(again.body.ticket.id).toBe(r.body.ticket.id);
    expect(writes).toHaveLength(1);
  });
  it("does not create a ticket many hours early, but keeps an already issued ticket idempotent", async () => {
    const a = {
      id: appointment,
      clinicId: clinic,
      status: "confirmed",
      confirmedDate: "2026-11-25",
      confirmedTime: "15:00",
    };
    reads.push(
      [a],
      [{ id: clinic }],
      [{ queueEnabled: true, checkInBefore: 60, checkInAfter: 120 }],
      []
    );
    expect(
      (
        await request("/api/hospitals/check-in", {
          appointmentId: appointment,
          consent: true,
        })
      ).status
    ).toBe(409);
    expect(writes).toHaveLength(0);
    const old = {
      id: "issued",
      arrivedAt:new Date(),
      visitDate: a.confirmedDate,
      visitTime: a.confirmedTime,
      status: "waiting",
    };
    reads.push(
      [a],
      [{ id: clinic }],
      [{ queueEnabled: true, checkInBefore: 60, checkInAfter: 120 }],
      [old]
    );
    expect(
      (
        await request("/api/hospitals/check-in", {
          appointmentId: appointment,
          consent: true,
        })
      ).body.ticket.id
    ).toBe("issued");
    expect(writes).toHaveLength(0);
  });
  it("issues a remote ticket only for enabled clinics and marks arrival separately",async()=>{
    const a={id:appointment,clinicId:clinic,status:'confirmed',confirmedDate:'2026-11-25',confirmedTime:'10:00'};
    reads.push([a],[{id:clinic}],[{queueEnabled:true,remoteQueueEnabled:false}],[]);
    expect((await request('/api/hospitals/check-in',{appointmentId:appointment,consent:true,mode:'online'})).status).toBe(409);
    reads.push([a],[{id:clinic}],[{queueEnabled:true,remoteQueueEnabled:true}],[]);
    const first=await request('/api/hospitals/check-in',{appointmentId:appointment,consent:true,mode:'online'});
    expect(first.status).toBe(200);expect(first.body.ticket.arrivedAt).toBeNull();expect(writes).toHaveLength(1);
    reads.push([a],[{id:clinic}],[{queueEnabled:true,remoteQueueEnabled:true}],[first.body.ticket]);
    const arrived=await request('/api/hospitals/check-in',{appointmentId:appointment,consent:true,mode:'arrival'});
    expect(arrived.status).toBe(200);expect(arrived.body.ticket.id).toBe(first.body.ticket.id);expect(arrived.body.ticket.arrivedAt).toBeTruthy();expect(writes).toHaveLength(1);expect(updates).toHaveLength(1);
  });
  it("allows an enabled online ticket earlier today but does not mark early arrival",async()=>{
    const a={id:appointment,clinicId:clinic,status:'confirmed',confirmedDate:'2026-11-25',confirmedTime:'15:00'};
    const profile={queueEnabled:true,remoteQueueEnabled:true,checkInBefore:60,checkInAfter:120};
    reads.push([a],[{id:clinic}],[profile],[]);
    const remote=await request('/api/hospitals/check-in',{appointmentId:appointment,consent:true,mode:'online'});expect(remote.status).toBe(200);
    reads.push([a],[{id:clinic}],[profile],[remote.body.ticket]);
    expect((await request('/api/hospitals/check-in',{appointmentId:appointment,consent:true,mode:'arrival'})).status).toBe(409);expect(updates).toHaveLength(0);
  });
  it("prevents staff from calling a remote patient before arrival and allows reception to confirm it",async()=>{
    mocks.staff.mockResolvedValue(true);const q={id:'ticket',status:'waiting',arrivedAt:null,visitDate:'2026-11-25',visitTime:'10:00',confirmedDate:'2026-11-25',confirmedTime:'10:00',appointmentStatus:'confirmed'};
    reads.push([{}],[q],[q]);
    expect((await request('/api/hospitals/'+clinic+'/queue/ticket/transition',{status:'called'})).status).toBe(409);expect(updates).toEqual([]);
    reads.push([{}],[q],[q]);
    expect((await request('/api/hospitals/'+clinic+'/queue/ticket/transition',{status:'arrived'})).status).toBe(200);expect(updates[0].arrivedAt).toBeTruthy();
  });
  it("hides cancelled and rescheduled tickets without exposing other patients", async () => {
    reads.push(
      [
        {
          id: "own",
          clinicId: clinic,
          userId: "patient-A",
          visitDate: "2026-11-25",
        },
      ],
      [
        {
          id: "own",
          appointmentStatus: "cancelled",
          confirmedDate: "2026-11-25",
          visitDate: "2026-11-25",
          confirmedTime: "10:00",
          visitTime: "10:00",
        },
        {
          id: "other",
          appointmentStatus: "confirmed",
          confirmedDate: "2026-11-25",
          visitDate: "2026-11-25",
          confirmedTime: "10:00",
          visitTime: "10:00",
        },
      ]
    );
    const r = await request("/api/hospitals/my/queue");
    expect(r.body.tickets).toEqual([]);
    expect(params()[0]).toContain("patient-A");
  });
  it("shows a readable destination only from the published hospital map", async () => {
    for (const published of [true, false]) {
      const q = {
        id: "own",
        clinicId: clinic,
        userId: "patient-A",
        visitDate: "2026-11-25",
        visitTime: "10:00",
        destination: "room",
        status: "waiting",
        priority: 0,
        createdAt: new Date(),
      };
      reads.push(
        [q],
        [
          {
            ...q,
            appointmentStatus: "confirmed",
            confirmedDate: q.visitDate,
            confirmedTime: q.visitTime,
          },
        ],
        [{ published, map: { nodes: [{ id: "room", label: "Кабинет 201" }] } }]
      );
      const r = await request("/api/hospitals/my/queue");
      expect(r.body.tickets[0].destinationLabel).toBe(
        published ? "Кабинет 201" : null
      );
    }
  });
  it("denies invalid lifecycle transitions before writing", async () => {
    reads.push([{ map: null }], [{ id: "t", status: "completed" }]);
    const r = await request(
      "/api/owner/hospitals/" + clinic + "/queue/t/transition",
      { status: "called" },
      { "x-owner": "yes" }
    );
    expect(r.status).toBe(409);
    expect(updates).toEqual([]);
  });
});
