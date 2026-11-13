(function (root) {
  "use strict";
  const today = (now = Date.now()) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(now));
  function monthInfo(value) {
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(value))
      throw Error("Некорректный месяц.");
    const [year, month] = value.split("-").map(Number);
    return {
      year,
      month,
      count: new Date(Date.UTC(year, month, 0)).getUTCDate(),
      offset: (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7,
    };
  }
  function shift(value, delta) {
    const { year, month } = monthInfo(value);
    const next = new Date(Date.UTC(year, month - 1 + delta, 1))
      .toISOString()
      .slice(0, 7);
    monthInfo(next);
    return next;
  }
  function stamp(date, time) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time || "")
    )
      return null;
    const parsed = Date.parse(date + "T" + time + ":00+05:00");
    if (
      !Number.isFinite(parsed) ||
      new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date
    )
      return null;
    return parsed;
  }
  function visits(rows) {
    const ids = new Set();
    return (Array.isArray(rows) ? rows : [])
      .filter(
        a => a && typeof a.id === "string" && !ids.has(a.id) && ids.add(a.id)
      )
      .map(a => {
        const confirmed =
          a.status !== "requested" &&
          stamp(a.confirmedDate, a.confirmedTime) !== null;
        const date = confirmed ? a.confirmedDate : a.requestedDate,
          time = confirmed ? a.confirmedTime : a.requestedTime;
        return {
          ...a,
          date,
          time,
          hasConfirmedTime: confirmed,
          start: stamp(date, time),
        };
      })
      .filter(a => a.start !== null)
      .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  }
  function closeVisits(rows, minutes = 60, now = Date.now()) {
    if (![15, 30, 60, 90, 120].includes(minutes))
      throw Error("Некорректный интервал.");
    const sorted = visits(rows).filter(
        a => a.status === "confirmed" && a.hasConfirmedTime && a.start >= now
      ),
      pairs = [];
    let total = 0;
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length; j++) {
        const gap = (sorted[j].start - sorted[i].start) / 60000;
        if (gap >= minutes) break;
        total++;
        if (pairs.length < 20)
          pairs.push({ first: sorted[i], second: sorted[j], gapMinutes: gap });
      }
    return { pairs, total, more: total > pairs.length };
  }
  root.DentalFamilyScheduleModel = Object.freeze({
    today,
    monthInfo,
    shift,
    stamp,
    visits,
    closeVisits,
  });
})(typeof window !== "undefined" ? window : globalThis);
