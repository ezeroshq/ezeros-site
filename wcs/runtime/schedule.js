// HUB timers on the EzerOS server (web app, phase 2). The HUB makes its timers the Apps Script way
// (ScriptApp.newTrigger('fn').timeBased().onWeekDay(...).atHour(7)...); services.js keeps each one's settings. This
// works out which are due, in the church's time zone, from when each last ran.

const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
// Timers that only help Google run faster (warm caches), or have nothing to do on the server.
export const SKIP_ON_SERVER = ['homeWarm', 'homeWarmOnce'];

/** Local date parts of a moment in a time zone. */
export function localParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'long', hourCycle: 'h23' });
  const p = {}; f.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
  return { date: p.year + '-' + p.month + '-' + p.day, hour: Number(p.hour), minute: Number(p.minute), weekday: String(p.weekday).toUpperCase() };
}

/** Is this timer due now? spec: the trigger's settings; last: when it last ran (ms, 0 = never); seen: when the server first saw it. */
export function isDue(spec, last, now, tz, seen) {
  if (SKIP_ON_SERVER.indexOf(spec.fn) >= 0) return false;
  const zone = spec.inTimezone || tz;
  if (spec.at !== undefined) { const t = +new Date(spec.at); return !last && now >= t; }                    // once, at a time
  if (spec.after !== undefined) return !last && now >= (seen || now) + Number(spec.after || 0);           // once, after a wait
  if (spec.everyMinutes) return !last || now - last >= Number(spec.everyMinutes) * 60000 - 30000;
  if (spec.everyHours) return !last || now - last >= Number(spec.everyHours) * 3600000 - 30000;
  const L = localParts(now, zone), hour = Number(spec.atHour || 0), ranToday = last && localParts(last, zone).date === L.date;
  if (!last && seen) { const S = localParts(seen, zone); if (S.date === L.date && S.hour > hour) return false; }   // made after today's hour: it starts next time, as on Google (a church going live Monday night doesn't get the Monday email then)
  if (spec.onWeekDay) return L.weekday === String(spec.onWeekDay).toUpperCase() && L.hour >= hour && !ranToday && (!last || now - last > 20 * 3600000);
  if (spec.everyWeeks) return L.weekday === 'MONDAY' && L.hour >= hour && !ranToday && (!last || now - last > 6 * 86400000);
  if (spec.everyDays) return L.hour >= hour && !ranToday && (!last || now - last >= (Number(spec.everyDays) - 1) * 86400000 + 20 * 3600000 - 1);
  return false;
}

/** Timers due now, oldest first. specs: the HUB's triggers; state: { id: { last, seen } }. */
export function dueTimers(specs, state, now, tz) {
  return (specs || []).filter(s => s && s.fn && DAYS && isDue(s, (state[s.id] || {}).last || 0, now, tz, (state[s.id] || {}).seen || now))
    .sort((a, b) => ((state[a.id] || {}).last || 0) - ((state[b.id] || {}).last || 0));
}
