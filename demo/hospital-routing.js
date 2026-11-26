"use strict";
var EmQadamModel = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // shared/hospital-routing.ts
  var hospital_routing_exports = {};
  __export(hospital_routing_exports, {
    checkInWindow: () => checkInWindow,
    findHospitalRoute: () => findHospitalRoute,
    nextVisit: () => nextVisit,
    preparationItems: () => preparationItems,
    queueAhead: () => queueAhead,
    visitMoment: () => visitMoment
  });
  var preparationItems = [
    "documents",
    "referral",
    "medications",
    "questions",
    "arrival"
  ];
  function checkInWindow(a, before = 60, after = 120, now = Date.now()) {
    const visit = visitMoment(a), day = a.confirmedDate;
    if (a.status !== "confirmed" || !day || !Number.isFinite(visit))
      return { state: "unconfirmed", opensAt: NaN, closesAt: NaN };
    const dayStart = Date.parse(day + "T00:00:00+05:00"), dayEnd = dayStart + 864e5 - 1;
    const opensAt = Math.max(dayStart, visit - before * 6e4), closesAt = Math.min(dayEnd, visit + after * 6e4);
    return {
      state: now < opensAt ? "early" : now > closesAt ? "late" : "open",
      opensAt,
      closesAt
    };
  }
  function visitMoment(a) {
    const confirmed = a.status === "confirmed" || a.status === "completed";
    const date = confirmed ? a.confirmedDate : a.requestedDate, time = confirmed ? a.confirmedTime : a.requestedTime;
    return date && time ? Date.parse(date + "T" + time + ":00+05:00") : NaN;
  }
  function nextVisit(visits, now = Date.now()) {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date(now));
    const active = visits.filter(
      (a) => ["requested", "confirmed"].includes(a.status) && Number.isFinite(visitMoment(a)) && (a.status === "confirmed" ? a.confirmedDate : a.requestedDate) >= today
    );
    return active.sort(
      (a, b) => Number(b.status === "confirmed") - Number(a.status === "confirmed") || visitMoment(a) - visitMoment(b) || a.id.localeCompare(b.id)
    )[0] || null;
  }
  function findHospitalRoute(map, from, to, stepFree = false) {
    const nodes = new Map(map.nodes.map((n) => [n.id, n]));
    if (!nodes.has(from) || !nodes.has(to)) return null;
    const distance = /* @__PURE__ */ new Map([[from, 0]]), previous = /* @__PURE__ */ new Map();
    const remaining = new Set(nodes.keys());
    while (remaining.size) {
      let current, best = Infinity;
      for (const id of remaining)
        if ((distance.get(id) ?? Infinity) < best) {
          best = distance.get(id);
          current = id;
        }
      if (current === void 0) break;
      if (current === to) {
        const ids = [to];
        while (ids[0] !== from) ids.unshift(previous.get(ids[0]));
        return { nodes: ids.map((id) => nodes.get(id)), meters: Math.round(best) };
      }
      remaining.delete(current);
      for (const e of map.edges) {
        if (e.closed) continue;
        const next = e.from === current ? e.to : e.to === current ? e.from : void 0;
        if (!next || !remaining.has(next) || !Number.isFinite(e.meters) || e.meters <= 0)
          continue;
        if (stepFree && (e.stairs || nodes.get(next)?.kind === "stairs" || nodes.get(current)?.kind === "stairs"))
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
  function queueAhead(rows, id) {
    const active = rows.filter((q) => q.status === "waiting" || q.status === "called").sort(
      (a, b) => Number(b.status === "called") - Number(a.status === "called") || b.priority - a.priority || a.visitTime.localeCompare(b.visitTime) || +new Date(a.createdAt) - +new Date(b.createdAt) || a.id.localeCompare(b.id)
    );
    return { active, ahead: active.findIndex((q) => q.id === id) };
  }
  return __toCommonJS(hospital_routing_exports);
})();
