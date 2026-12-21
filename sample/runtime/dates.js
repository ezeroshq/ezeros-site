// Dates in the church's time zone, the way Google's Utilities.formatDate / parseDate and Sheets handle them.
// Patterns are Java SimpleDateFormat style (yyyy-MM-dd, EEEE, MMMM d, h:mm a, ...), which the HUB code uses throughout.

const fmtCache = {};
function parts(date, tz) {
  const key = tz || 'UTC';
  const f = fmtCache[key] || (fmtCache[key] = new Intl.DateTimeFormat('en-US', { timeZone: key, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' }));
  const o = {}; f.formatToParts(date).forEach(p => { o[p.type] = p.value; });
  return { y: +o.year, M: +o.month, d: +o.day, H: +o.hour % 24, m: +o.minute, s: +o.second, dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) };
}
/** Minutes the zone is ahead of UTC at this moment. */
export function tzOffset(date, tz) {
  const p = parts(date, tz);
  return Math.round((Date.UTC(p.y, p.M - 1, p.d, p.H, p.m, p.s) - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}
/** The moment that reads y-M-d H:m:s on a wall clock in tz. */
export function zoned(y, M, d, H, m, s, tz) {
  const guess = Date.UTC(y, M - 1, d, H || 0, m || 0, s || 0);
  let t = guess - tzOffset(new Date(guess), tz) * 60000;
  t = guess - tzOffset(new Date(t), tz) * 60000;   // second pass settles daylight-saving edges
  return new Date(t);
}

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n, w) => String(n).padStart(w, '0');

export function formatDate(date, tz, pattern) {
  const dt = date instanceof Date ? date : new Date(date);
  if (isNaN(dt.getTime())) throw new Error('Invalid argument: date');
  const p = parts(dt, tz), out = [], pat = String(pattern);
  for (let i = 0; i < pat.length;) {
    const ch = pat[i];
    if (ch === "'") {   // quoted text; '' is a single quote
      let j = i + 1, lit = '';
      if (pat[j] === "'") { out.push("'"); i += 2; continue; }
      while (j < pat.length) { if (pat[j] === "'") { if (pat[j + 1] === "'") { lit += "'"; j += 2; continue; } break; } lit += pat[j++]; }
      out.push(lit); i = j + 1; continue;
    }
    if (!/[A-Za-z]/.test(ch)) { out.push(ch); i++; continue; }
    let n = 1; while (pat[i + n] === ch) n++;
    i += n;
    switch (ch) {
      case 'y': out.push(n === 2 ? pad(p.y % 100, 2) : pad(p.y, n)); break;
      case 'Y': out.push(n === 2 ? pad(p.y % 100, 2) : pad(p.y, n)); break;
      case 'M': case 'L': out.push(n >= 4 ? MON[p.M - 1] : n === 3 ? MON[p.M - 1].slice(0, 3) : pad(p.M, n)); break;
      case 'd': out.push(pad(p.d, n)); break;
      case 'E': out.push(n >= 4 ? DAY[p.dow] : DAY[p.dow].slice(0, 3)); break;
      case 'u': out.push(String(p.dow || 7)); break;
      case 'H': out.push(pad(p.H, n)); break;
      case 'k': out.push(pad(p.H || 24, n)); break;
      case 'h': out.push(pad(p.H % 12 || 12, n)); break;
      case 'K': out.push(pad(p.H % 12, n)); break;
      case 'm': out.push(pad(p.m, n)); break;
      case 's': out.push(pad(p.s, n)); break;
      case 'S': out.push(pad(dt.getUTCMilliseconds(), 3).slice(0, n)); break;
      case 'a': out.push(p.H < 12 ? 'AM' : 'PM'); break;
      case 'D': { const start = Date.UTC(p.y, 0, 1), now = Date.UTC(p.y, p.M - 1, p.d); out.push(pad((now - start) / 86400000 + 1, n)); break; }
      case 'w': { const t = new Date(Date.UTC(p.y, p.M - 1, p.d)), jan1 = new Date(Date.UTC(p.y, 0, 1)); out.push(pad(Math.floor(((t - jan1) / 86400000 + jan1.getUTCDay()) / 7) + 1, n)); break; }
      case 'X': case 'Z': case 'x': { const o = tzOffset(dt, tz), sg = o < 0 ? '-' : '+', a = Math.abs(o);
        out.push(ch === 'X' && o === 0 ? 'Z' : sg + pad(Math.floor(a / 60), 2) + (n >= 3 || ch === 'X' && n === 3 ? ':' : '') + pad(a % 60, 2)); break; }
      case 'z': { const o = tzOffset(dt, tz); out.push('GMT' + (o < 0 ? '-' : '+') + pad(Math.floor(Math.abs(o) / 60), 2) + ':' + pad(Math.abs(o) % 60, 2)); break; }
      default: out.push(ch.repeat(n));
    }
  }
  return out.join('');
}

/** Utilities.parseDate for the patterns the HUB uses (digits, month names, h/a). */
export function parseDate(text, tz, pattern) {
  const pat = String(pattern), s = String(text); let i = 0, j = 0; const v = { y: 1970, M: 1, d: 1, H: 0, m: 0, s: 0, pm: null };
  while (i < pat.length) {
    const ch = pat[i]; let n = 1; while (pat[i + n] === ch) n++;
    if (/[yMdHhmsa]/.test(ch)) {
      if (ch === 'a') { const t = s.slice(j, j + 2).toUpperCase(); v.pm = t === 'PM'; j += 2; }
      else if (ch === 'M' && n >= 3) { const name = MON.find(x => s.slice(j).toLowerCase().startsWith((n === 3 ? x.slice(0, 3) : x).toLowerCase())); if (!name) throw new Error('Unparseable date: "' + s + '"'); v.M = MON.indexOf(name) + 1; j += n === 3 ? 3 : name.length; }
      else { const m = s.slice(j).match(/^\d+/); if (!m) throw new Error('Unparseable date: "' + s + '"'); v[ch === 'h' ? 'H' : ch] = +m[0]; j += m[0].length; }
    } else j += n;
    i += n;
  }
  if (v.pm !== null) v.H = (v.H % 12) + (v.pm ? 12 : 0);
  return zoned(v.y, v.M, v.d, v.H, v.m, v.s, tz);
}

/** A Date whose local time is the church's time zone, the way Apps Script's Date uses the script's time zone.
 *  The server runs in UTC, so without this `new Date(2026, 11, 1)` was midnight UTC (7 PM the day before in North
 *  Carolina) and `new Date(y, m, d, 12, 0)` was noon UTC (7 AM there). new Date(), new Date(ms) and Date.now() are
 *  unchanged; only the "local" parts (y, M, d, H, m, s) are read and written in tz. `x instanceof Date` stays true
 *  for every Date, including ones the sheets and services make.
 *  runHub (engine.js) puts it in place as the global Date only while the HUB code runs (that part is synchronous), then
 *  puts the real Date back. It is never a variable named Date inside makeHub: the bundler would rename that variable to
 *  Date2, and the HUB code sent to browsers as text (skinClient_, pickerClient_) broke on phones (.490, Dec 20). */
const RealDate = globalThis.Date, zonedCache = {};
export function zonedDateClass(tz) {
  const Real = RealDate;
  if (!tz || tz === 'UTC' || tz === 'Etc/UTC') return Real;
  if (zonedCache[tz]) return zonedCache[tz];
  const wall = (t, tz2) => { const p = parts(new Real(t), tz2); return [p.y, p.M - 1, p.d, p.H, p.m, p.s, ((t % 1000) + 1000) % 1000, p.dow]; };
  const at = (y, mo, d, H, mi, s, ms) => {   // normalizes overflow (day 0, month 12, hour 25 ...) like Date does
    const n = new Real(Real.UTC(y, mo, d, H, mi, s, ms)), t = zoned(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), n.getUTCHours(), n.getUTCMinutes(), n.getUTCSeconds(), tz).getTime();
    return t + n.getUTCMilliseconds();
  };
  class ZDate extends Real {
    constructor(...a) {
      if (a.length >= 2) { const n = a.map(Number); super(at(n[0] >= 0 && n[0] <= 99 ? 1900 + n[0] : n[0], n[1], a.length > 2 ? n[2] : 1, n[3] || 0, n[4] || 0, n[5] || 0, n[6] || 0)); }
      else if (a.length === 1) super(a[0] instanceof Real ? a[0].getTime() : a[0]);
      else super();
    }
    static [Symbol.hasInstance](x) { return x instanceof Real; }
    _w() { const t = this.getTime(); if (this.__t !== t) { this.__t = t; this.__w = isNaN(t) ? [NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN] : wall(t, tz); } return this.__w; }
    _set(i, v) { const w = this._w().slice(0, 7); v.forEach((x, k) => { w[i + k] = Number(x); }); return this.setTime(at(w[0], w[1], w[2], w[3], w[4], w[5], w[6])); }
    getFullYear() { return this._w()[0]; } getMonth() { return this._w()[1]; } getDate() { return this._w()[2]; } getDay() { return this._w()[7]; }
    getHours() { return this._w()[3]; } getMinutes() { return this._w()[4]; } getSeconds() { return this._w()[5]; }
    getYear() { return this._w()[0] - 1900; }
    getTimezoneOffset() { return isNaN(this.getTime()) ? NaN : -tzOffset(this, tz); }
    setFullYear(...v) { return this._set(0, v); } setMonth(...v) { return this._set(1, v); } setDate(v) { return this._set(2, [v]); }
    setHours(...v) { return this._set(3, v); } setMinutes(...v) { return this._set(4, v); } setSeconds(...v) { return this._set(5, v); }
  }
  ZDate.now = Real.now; ZDate.UTC = Real.UTC; ZDate.parse = Real.parse;
  return (zonedCache[tz] = ZDate);
}
