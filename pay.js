/* OneBuck pay-period math: works out which paycheck a date belongs to. */
(function (root) {
  "use strict";
  const mk = (y, m, d) => new Date(y, m, d, 12);               // noon avoids daylight-saving surprises
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const clampDay = (y, m, d) => mk(y, m, Math.min(d, daysIn(y, m)));
  const addDays = (dt, n) => mk(dt.getFullYear(), dt.getMonth(), dt.getDate() + n);
  const pad = (n) => String(n).padStart(2, "0");
  const toIso = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  const fromIso = (s) => { const [y, m, d] = s.split("-").map(Number); return mk(y, m - 1, d); };
  const norm = (dt) => mk(dt.getFullYear(), dt.getMonth(), dt.getDate());

  /** Returns { start, end } as Dates: start = payday, end = next payday (not included). */
  function periodFor(s, date) {
    const dt = norm(date), y = dt.getFullYear(), m = dt.getMonth();
    if (s.pay_frequency === "biweekly") {
      const a = fromIso(s.pay_anchor);
      const days = Math.round((dt - a) / 86400000);
      const start = addDays(a, Math.floor(days / 14) * 14);
      return { start, end: addDays(start, 14) };
    }
    if (s.pay_frequency === "semimonthly") {
      const d1 = Math.min(s.pay_day1, s.pay_day2), d2 = Math.max(s.pay_day1, s.pay_day2);
      const c = [];
      for (let k = -1; k <= 1; k++) {
        const yy = new Date(y, m + k, 1).getFullYear(), mm = new Date(y, m + k, 1).getMonth();
        c.push(clampDay(yy, mm, d1), clampDay(yy, mm, d2));
      }
      c.sort((a, b) => a - b);
      let i = c.length - 1;
      while (i > 0 && c[i] > dt) i--;
      return { start: c[i], end: c[i + 1] };
    }
    // monthly
    let start = clampDay(y, m, s.pay_day1);
    if (start > dt) start = clampDay(new Date(y, m - 1, 1).getFullYear(), new Date(y, m - 1, 1).getMonth(), s.pay_day1);
    const nm = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    return { start, end: clampDay(nm.getFullYear(), nm.getMonth(), s.pay_day1) };
  }
  const prevPeriod = (s, p) => periodFor(s, addDays(p.start, -1));
  const nextPeriod = (s, p) => periodFor(s, p.end);

  function label(p) {
    const last = addDays(p.end, -1);
    const o = { month: "short", day: "numeric" };
    const a = p.start.toLocaleDateString("en-US", o), b = last.toLocaleDateString("en-US", o);
    return a === b ? a : `${a} – ${b}`;
  }
  const FREQ_NAMES = { monthly: "Monthly", semimonthly: "Semi-monthly (twice a month)", biweekly: "Biweekly (every 2 weeks)" };

  root.OneBuckPay = { periodFor, prevPeriod, nextPeriod, label, toIso, fromIso, addDays, norm, FREQ_NAMES };
})(typeof window !== "undefined" ? window : module.exports);
