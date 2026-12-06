import { describe, it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({ notify: vi.fn(async () => {}), queue: [] as any[][], writes: [] as any[], affected: [] as number[] }));
vi.mock("./notifications", () => ({ notifyWaitlistOffer: mocks.notify }));
vi.mock("./appointments", () => ({
  db: async () => ({
    select: () => {
      const rows = mocks.queue.shift() || [];
      const c: any = { from: () => c, where: () => c, orderBy: () => c, limit: () => c, innerJoin: () => c, then: (y: any, n: any) => Promise.resolve(rows).then(y, n) };
      return c;
    },
    update: () => ({ set: (v: any) => ({ where: () => { mocks.writes.push(v); return Promise.resolve([{ affectedRows: mocks.affected.shift() ?? 1 }]); } }) }),
  }),
}));
import { offerExpiry, freedSlotOf, offerFreedSlot, expireAutoOffers } from "./waitlistOffers";

const now = Date.parse("2026-12-10T09:00:00+05:00");
beforeEach(() => {
  mocks.queue = [];
  mocks.writes = [];
  mocks.affected = [];
  mocks.notify.mockClear();
});
describe("Waiting list: a freed time goes to the first in line", () => {
  it("gives two hours to answer, ending at least an hour before the visit", () => {
    expect(offerExpiry("2026-12-11", "10:00", now)).toBe(now + 2 * 3600000);
    expect(offerExpiry("2026-12-10", "11:30", now)).toBe(Date.parse("2026-12-10T10:30:00+05:00"));
  });
  it("frees only a time the clinic had confirmed", () => {
    expect(freedSlotOf({ clinicId: "c1", status: "confirmed", confirmedDate: "2026-12-11", confirmedTime: "10:00" })).toEqual({ clinicId: "c1", date: "2026-12-11", time: "10:00" });
    expect(freedSlotOf({ clinicId: "c1", status: "requested", confirmedDate: null, confirmedTime: null })).toBeNull();
  });
  it("offers the time to the earliest matching patient and notifies them", async () => {
    mocks.queue = [[{ id: "c1" }], [], [], [{ id: "w1", userId: "u1" }, { id: "w2", userId: "u2" }]];
    expect(await offerFreedSlot("c1", "2026-12-11", "10:00", now)).toBe("w1");
    expect(mocks.writes[0]).toMatchObject({ status: "offered", offerDate: "2026-12-11", offerTime: "10:00", autoOffer: true });
    expect(+mocks.writes[0].expiresAt).toBe(now + 2 * 3600000);
    expect(mocks.notify).toHaveBeenCalledWith("u1", "w1", "2026-12-11T10:00");
  });
  it("skips a patient whose entry changed in the meantime", async () => {
    mocks.queue = [[{ id: "c1" }], [], [], [{ id: "w1", userId: "u1" }, { id: "w2", userId: "u2" }]];
    mocks.affected = [0, 1];
    expect(await offerFreedSlot("c1", "2026-12-11", "10:00", now)).toBe("w2");
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });
  it("does nothing when the time is taken, already offered, too close or the clinic is paused", async () => {
    mocks.queue = [[{ id: "c1" }], [{ id: "someone" }]];
    expect(await offerFreedSlot("c1", "2026-12-11", "10:00", now)).toBeNull();
    mocks.queue = [[{ id: "c1" }], [], [{ id: "w9" }]];
    expect(await offerFreedSlot("c1", "2026-12-11", "10:00", now)).toBeNull();
    mocks.queue = [[]];
    expect(await offerFreedSlot("c1", "2026-12-11", "10:00", now)).toBeNull();
    expect(await offerFreedSlot("c1", "2026-12-10", "10:15", now)).toBeNull();
    expect(await offerFreedSlot("c1", "11.12.2026", "10:00", now)).toBeNull();
    expect(mocks.writes).toHaveLength(0);
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it("passes an unanswered offer to the next patient and keeps the first one waiting", async () => {
    mocks.queue = [[{ id: "w1", clinicId: "c1", offerDate: "2026-12-11", offerTime: "10:00" }], [{ id: "c1" }], [], [], [{ id: "w2", userId: "u2" }]];
    await expireAutoOffers(now);
    expect(mocks.writes[0]).toEqual({ status: "waiting", offerDate: null, offerTime: null, expiresAt: null, autoOffer: false, skipSlot: "2026-12-11T10:00" });
    expect(mocks.writes[1]).toMatchObject({ status: "offered", offerDate: "2026-12-11", offerTime: "10:00" });
    expect(mocks.notify).toHaveBeenCalledWith("u2", "w2", "2026-12-11T10:00");
  });
});
