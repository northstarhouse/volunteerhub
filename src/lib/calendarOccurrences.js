// Turns the raw calendar events into concrete occurrences within a date range, expanding repeating events
// (monthly "4th Thursday", weekly, daily). Same logic the Portal's home page uses for "Happening This Week",
// so both show the same list.
import { parseIcalDate } from './db.js';

const WEEKDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function nthWeekdayOfMonth(year, month, weekday, n) {
  if (n > 0) {
    const first = new Date(year, month, 1);
    const offset = (weekday - first.getDay() + 7) % 7;
    return new Date(year, month, 1 + offset + (n - 1) * 7);
  }
  const last = new Date(year, month + 1, 0);
  const offsetEnd = (last.getDay() - weekday + 7) % 7;
  return new Date(year, month, last.getDate() - offsetEnd + (n + 1) * 7);
}

function expandRecurring(ev, rangeStart, rangeEnd) {
  const rrule = ev.RRULE, dtStartStr = ev.DTSTART;
  if (!rrule || !dtStartStr) return [];
  const start = parseIcalDate(dtStartStr);
  if (!start) return [];
  const params = {};
  rrule.split(';').forEach(pair => { const kv = pair.split('='); if (kv[0]) params[kv[0]] = kv[1]; });
  const freq = params.FREQ;
  const interval = parseInt(params.INTERVAL || '1', 10) || 1;
  const until = params.UNTIL ? parseIcalDate(params.UNTIL) : null;
  const count = params.COUNT ? parseInt(params.COUNT, 10) : null;
  const exDates = {};
  if (ev.EXDATE) ev.EXDATE.split(',').forEach(x => { const d = parseIcalDate(x); if (d) exDates[d.toISOString().slice(0, 10)] = true; });
  const out = [];
  const hh = start.getHours(), mm = start.getMinutes();
  if (freq === 'MONTHLY' && params.BYDAY) {
    const m = params.BYDAY.match(/(-?\d+)([A-Z]{2})/);
    if (!m) return [];
    const n = parseInt(m[1], 10), wd = WEEKDAY[m[2]];
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    let occCount = 0;
    for (let i = 0; i < 600; i++) {
      const occ = nthWeekdayOfMonth(cursor.getFullYear(), cursor.getMonth(), wd, n);
      occ.setHours(hh, mm, 0, 0);
      if (occ >= start) {
        if (until && occ > until) break;
        occCount++;
        if (count && occCount > count) break;
        if (occ >= rangeStart && occ <= rangeEnd && !exDates[occ.toISOString().slice(0, 10)]) out.push(occ);
        if (occ > rangeEnd) break;
      }
      cursor.setMonth(cursor.getMonth() + interval);
    }
  } else if (freq === 'WEEKLY' || freq === 'DAILY') {
    const stepDays = freq === 'WEEKLY' ? 7 * interval : interval;
    let cur = new Date(start.getTime());
    let occCount = 0;
    for (let j = 0; j < 3000; j++) {
      if (until && cur > until) break;
      occCount++;
      if (count && occCount > count) break;
      if (cur >= rangeStart && cur <= rangeEnd && !exDates[cur.toISOString().slice(0, 10)]) out.push(new Date(cur.getTime()));
      if (cur > rangeEnd) break;
      cur = new Date(cur.getTime() + stepDays * 86400000);
    }
  }
  return out;
}

export function occurrencesInRange(events, rangeStart, rangeEnd) {
  const out = [];
  events.forEach(ev => {
    const origStart = parseIcalDate(ev.DTSTART);
    const origEnd = ev.DTEND ? parseIcalDate(ev.DTEND) : null;
    const durationMs = origStart && origEnd ? origEnd - origStart : null;
    if (ev.RRULE) {
      expandRecurring(ev, rangeStart, rangeEnd).forEach(occStart => {
        out.push({ ...ev, _occStart: occStart, _occEnd: durationMs != null ? new Date(occStart.getTime() + durationMs) : null });
      });
    } else if (origStart && origStart >= rangeStart && origStart <= rangeEnd) {
      out.push({ ...ev, _occStart: origStart, _occEnd: origEnd });
    }
  });
  out.sort((a, b) => a._occStart - b._occStart);
  return out;
}
