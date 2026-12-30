// A spreadsheet that lives in the church's own database instead of Google Sheets. It answers the same calls the HUB
// code makes on SpreadsheetApp (getRange, getValues, appendRow, ...) with the same results, so the HUB code runs
// unchanged. Every tab stays in memory while the server is warm: reading a tab costs nothing, and only tabs that
// changed are written back to storage at the end of each request.
//
// storage (all synchronous):  tabNames() → [key]   read(key) → { rows, fmt } | null   write(key, { rows, fmt })   drop(key)
// A tab's key is its name for the church's main spreadsheet, and "<spreadsheet id>␟<name>" for any other spreadsheet.

import { zoned, formatDate } from './dates.js';

export const SEP = '\u241F';
export const encodeValue = v => v instanceof Date ? { $d: v.toISOString() } : v;
export const decodeValue = v => v && typeof v === 'object' && v.$d ? new Date(v.$d) : v;

/** What Sheets stores when a value is typed into a cell (setValue/setValues/appendRow). */
export function coerce(v, fmt, tz) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : new Date(v.getTime());
  if (typeof v === 'number') return isFinite(v) ? v : '#NUM!';
  if (typeof v === 'boolean') return v;
  if (typeof v !== 'string') return String(v);
  if (fmt === '@') return v;
  if (v[0] === "'") return v.slice(1);
  if (v[0] === '=') return v;   // a formula: kept as written, worked out when read
  const t = v.trim();
  if (/^-?\d+(\.\d+)?$/.test(t) && !(t.length > 1 && t[0] === '0' && t[1] !== '.') && t.length < 16) return Number(t);
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return zoned(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), tz);
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?$/);
  if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
    let h = +(m[4] || 0); if (m[7]) h = (h % 12) + (/p/i.test(m[7]) ? 12 : 0);
    return zoned(+m[3], +m[1], +m[2], h, +(m[5] || 0), +(m[6] || 0), tz);
  }
  return v;
}

const colNum = s => s.toUpperCase().split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const colName = n => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };

const REF = '#REF!', ERRS = [REF, '#ERROR!', '#NUM!', '#DIV/0!', '#N/A', '#VALUE!', '#NAME?', '#NULL!'];   // the last five come in with copied Google Sheets
/** Works out the small formulas the HUB writes: =E5-F5, =E5+N(I5)-F5, =40-H7. */
function evalFormula(f, cellValue) {
  const src = f.slice(1).replace(/\s+/g, ''); let i = 0;
  const num = v => (typeof v === 'number' ? v : v instanceof Date ? v.getTime() / 86400000 + 25569 : Number(v) || 0);
  const fin = v => { if (!isFinite(v)) throw new Error('#NUM!'); return v; };   // every number and step: 1/(1/0) isn't 0 (Kyle's PR 449 and 451 reviews)
  const ref = v => { if (ERRS.indexOf(v) >= 0) throw new Error(v); return fin(num(v)); };   // an error passes through, never counts as 0 (Kyle's PR 430 and 443 reviews)
  function atom() {
    if (src[i] === '(') { i++; const v = expr(); i++; return v; }
    if (src[i] === '-') { i++; return -atom(); }
    if (src[i] === '+') { i++; return atom(); }
    let m = src.slice(i).match(/^N\(/i); if (m) { i += 2; const v = expr(); i++; return num(v); }
    m = src.slice(i).match(/^\$?([A-Z]{1,3})\$?(\d+)/i); if (m) { i += m[0].length; return ref(cellValue(+m[2], colNum(m[1]))); }
    m = src.slice(i).match(/^\d+(\.\d+)?/); if (m) { i += m[0].length; return fin(Number(m[0])); }
    throw new Error('formula');
  }
  function term() { let v = atom(); while (src[i] === '*' || src[i] === '/') { const op = src[i++], b = atom(); v = fin(op === '*' ? v * b : v / b); } return v; }
  function expr() { let v = term(); while (src[i] === '+' || src[i] === '-') { const op = src[i++], b = term(); v = fin(op === '+' ? v + b : v - b); } return v; }
  try { const v = expr(); return i === src.length ? v : '#ERROR!'; } catch (e) { return ERRS.indexOf(e.message) >= 0 ? e.message : '#ERROR!'; }
}

const NOOP = /^(set(Font|Background|Border|Wrap|Note|DataValidation|HorizontalAlignment|VerticalAlignment|TextStyle|FrozenRows|FrozenColumns|ColumnWidth|RowHeight|TabColor|ShowHyperlink|TextRotation)|autoResize|hide|show|protect|merge|breakApart|activate|clearFormat|clearNote|clearDataValidations|createFilter|removeProtection|setConditionalFormatRules|setColumnWidths|setRowHeights)/;

export class Workbook {
  constructor(storage, opts) {
    this.storage = storage; this.tz = (opts && opts.tz) || 'America/New_York';
    this.mainId = (opts && opts.mainId) || 'MAIN';
    this.tabs = new Map(); this.dirty = new Set(); this.loaded = false;
  }
  key(id, name) { return !id || id === this.mainId ? name : id + SEP + name; }
  loadIndex() {
    if (this.loaded) return; this.loaded = true;
    for (const k of this.storage.tabNames()) if (!this.tabs.has(k)) this.tabs.set(k, null);   // null: not read yet
  }
  tab(key) {
    this.loadIndex();
    if (!this.tabs.has(key)) return null;
    let t = this.tabs.get(key);
    if (!t) { const r = this.storage.read(key) || { rows: [], fmt: {} }; t = { rows: r.rows.map(row => row.map(decodeValue)), fmt: r.fmt || {} }; this.tabs.set(key, t); }
    return t;
  }
  create(key) { this.loadIndex(); if (this.tabs.get(key)) return this.tabs.get(key); const t = { rows: [], fmt: {} }; this.tabs.set(key, t); this.dirty.add(key); return t; }
  drop(key) { this.tabs.delete(key); this.dirty.delete(key); this.storage.drop(key); }
  /** Write changed tabs to storage. */
  flush() {
    for (const k of this.dirty) { const t = this.tabs.get(k); if (t) this.storage.write(k, { rows: t.rows.map(r => r.map(encodeValue)), fmt: t.fmt }); }
    const n = this.dirty.size; this.dirty.clear(); return n;
  }
  /** Undo unsaved changes (a request that failed part way): those tabs are read again from storage. */
  rollback() { for (const k of this.dirty) this.tabs.set(k, this.storage.read(k) ? null : undefined); for (const [k, v] of this.tabs) if (v === undefined) this.tabs.delete(k); this.dirty.clear(); }
  names(id) { this.loadIndex(); const pre = !id || id === this.mainId ? null : id + SEP; return [...this.tabs.keys()].filter(k => pre ? k.startsWith(pre) : k.indexOf(SEP) < 0).map(k => pre ? k.slice(pre.length) : k); }

  /** The SpreadsheetApp stand-in. */
  app() {
    const wb = this;
    const book = id => ({
      getId: () => id, getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',   // the real sheet (hub.ezeros.com never existed: Dec 13 the huddle's attendance link went nowhere) getName: () => 'Team HUB', rename: () => book(id),
      getSpreadsheetTimeZone: () => wb.tz,
      getSheetByName: name => wb.tab(wb.key(id, String(name))) ? wb.sheet(id, String(name)) : null,
      getSheets: () => wb.names(id).map(n => wb.sheet(id, n)),
      insertSheet: name => { name = String(name || ('Sheet' + (wb.names(id).length + 1)));
        if (wb.tab(wb.key(id, name))) throw new Error('A sheet with the name "' + name + '" already exists. Please enter another name.');
        wb.create(wb.key(id, name)); return wb.sheet(id, name); },
      deleteSheet: sh => wb.drop(wb.key(id, sh.getName())),
      getActiveSheet: () => { const n = wb.names(id)[0]; return n ? wb.sheet(id, n) : null; },
      toast: () => {}
    });
    return {
      openById: id => book(String(id) === 'SHEET' ? wb.mainId : String(id)),
      openByUrl: url => book(((String(url).match(/\/d\/([\w-]+)/) || [])[1]) || wb.mainId),
      getActiveSpreadsheet: () => book(wb.mainId),
      create: name => { const id = 'ss-' + Math.random().toString(36).slice(2, 12); wb.create(wb.key(id, 'Sheet1')); return book(id); },
      flush: () => {},
      newDataValidation: () => new Proxy({}, { get: (t, k) => k === 'build' ? () => ({}) : () => t }),
      BorderStyle: {}, WrapStrategy: {}, ProtectionType: {}
    };
  }

  sheet(id, name) {
    const wb = this; let key = wb.key(id, name);
    const T = () => { const t = wb.tab(key); if (!t) throw new Error('Sheet ' + name + ' was deleted.'); return t; };
    const touch = () => wb.dirty.add(key);
    const lastRow = () => { const r = T().rows; for (let i = r.length - 1; i >= 0; i--) if (r[i] && r[i].some(v => v !== '' && v !== null && v !== undefined)) return i + 1; return 0; };
    const lastCol = () => { let c = 0; T().rows.forEach(r => { for (let j = (r || []).length - 1; j >= 0; j--) if (r[j] !== '' && r[j] !== undefined && r[j] !== null) { c = Math.max(c, j + 1); break; } }); return c; };
    const fmtOf = (r, c) => { const f = T().fmt; return f[r + ':' + c] || f['*:' + c] || ''; };
    const raw = (r, c) => { const row = T().rows[r - 1]; const v = row ? row[c - 1] : ''; return v === undefined || v === null ? '' : v; };
    // A value typed with a leading ' is plain text in Google Sheets, even when it starts with =. Such cells are marked
    // 't:<row>:<col>' in the tab's format map so reads give the text back instead of working out a formula (Kyle's PR 205 review).
    const quoted = (r, c) => !!T().fmt['t:' + r + ':' + c];
    // seen: within one read each formula is worked out once, and one that points back at itself is #REF!. Without it a few typed
    // characters (=B2+B2+B2 in B2) meant billions of steps, and that tab never opened again (security sweep, Dec 25). A chain over
    // 200 cells long is #REF! too, unless this read already worked out part of it: a right number or #REF!, never a wrong number.
    // So reading a whole range can show #REF! in a cell that reads fine by itself: the cells of one read share `seen`, and a #REF! from
    // the 200 limit is kept there on purpose. Working those out again each time would bring the hang back (Kyle's PR 443 review).
    const val = (r, c, seen, depth) => { const v = raw(r, c); if (typeof v !== 'string' || v[0] !== '=' || quoted(r, c)) return v;
      const k = r + ':' + c, n = depth || 0; seen = seen || new Map(); if (seen.has(k)) return seen.get(k); if (n > 200) return REF;
      seen.set(k, REF); const x = evalFormula(v, (rr, cc) => val(rr, cc, seen, n + 1)); seen.set(k, x); return x; };
    const put = (r, c, v) => { const rows = T().rows; while (rows.length < r) rows.push([]); const row = rows[r - 1] || (rows[r - 1] = []); while (row.length < c - 1) row.push(''); const fm = fmtOf(r, c), tk = 't:' + r + ':' + c;
      if (typeof v === 'string' && v[0] === "'" && v[1] === '=' && fm !== '@') T().fmt[tk] = 1; else if (T().fmt[tk]) delete T().fmt[tk];
      row[c - 1] = coerce(v, fm, wb.tz); };
    const display = (v, r, c) => {
      if (v instanceof Date) { const f = fmtOf(r, c); return formatDate(v, wb.tz, f === 'yyyy-mm-dd' ? 'yyyy-MM-dd' : (v.getTime() % 86400000 === 0 || formatDate(v, wb.tz, 'HH:mm:ss') === '00:00:00') ? 'M/d/yyyy' : 'M/d/yyyy H:mm:ss'); }
      if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
      if (typeof v === 'number' && fmtOf(r, c) === '$#,##0.00') return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return String(v);
    };
    function range(r, c, nr, nc) {
      if (!(r >= 1) || !(c >= 1)) throw new Error('Exception: The starting row or column of the range is too small.');
      nr = nr === undefined ? 1 : nr; nc = nc === undefined ? 1 : nc;
      if (!(nr >= 1) || !(nc >= 1)) throw new Error('Exception: The number of rows in the range must be at least 1.');
      const grid = f => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(f(r + i, c + j)); out.push(row); } return out; };
      const self = {
        getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getLastRow: () => r + nr - 1, getLastColumn: () => c + nc - 1,
        getSheet: () => sh, getA1Notation: () => colName(c) + r + (nr > 1 || nc > 1 ? ':' + colName(c + nc - 1) + (r + nr - 1) : ''),
        getValues: () => { const seen = new Map(); return grid((i, j) => val(i, j, seen)); },
        getValue: () => val(r, c),
        getDisplayValues: () => { const seen = new Map(); return grid((i, j) => display(val(i, j, seen), i, j)); },
        getDisplayValue: () => display(val(r, c), r, c),
        getFormulas: () => grid((i, j) => { const v = raw(i, j); return typeof v === 'string' && v[0] === '=' && !quoted(i, j) ? v : ''; }),
        getFormula: () => { const v = raw(r, c); return typeof v === 'string' && v[0] === '=' && !quoted(r, c) ? v : ''; },
        setValues: vals => {
          if (!Array.isArray(vals) || vals.length !== nr) throw new Error('Exception: The number of rows in the data does not match the number of rows in the range. The data has ' + (vals || []).length + ' but the range has ' + nr + '.');
          vals.forEach(row => { if (!Array.isArray(row) || row.length !== nc) throw new Error('Exception: The number of columns in the data does not match the number of columns in the range. The data has ' + (row || []).length + ' but the range has ' + nc + '.'); });
          vals.forEach((row, i) => row.forEach((v, j) => put(r + i, c + j, v))); touch(); return self; },
        setValue: v => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) put(r + i, c + j, v); touch(); return self; },
        setFormula: f => self.setValue(f), setFormulas: f => self.setValues(f),
        clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (T().rows[r + i - 1]) T().rows[r + i - 1][c + j - 1] = ''; touch(); return self; },
        clear: () => self.clearContent(),
        setNumberFormat: f => { const fm = T().fmt; if (nr >= 500 || r === 1 && nr >= 999) { for (let j = 0; j < nc; j++) fm['*:' + (c + j)] = f; } else for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fm[(r + i) + ':' + (c + j)] = f; touch(); return self; },
        setNumberFormats: fs => { fs.forEach((row, i) => row.forEach((f, j) => { T().fmt[(r + i) + ':' + (c + j)] = f; })); touch(); return self; },
        getNumberFormat: () => fmtOf(r, c) || 'General',
        offset: (dr, dc, nr2, nc2) => range(r + dr, c + dc, nr2 === undefined ? nr : nr2, nc2 === undefined ? nc : nc2),
        sort: spec => {   // { column, ascending } or a column number
          const s = typeof spec === 'number' ? { column: spec, ascending: true } : spec, k = s.column - c, asc = s.ascending !== false;
          const rows = grid((i, j) => raw(i, j));
          rows.sort((a, b) => { const x = a[k], y = b[k]; const cmp = x < y ? -1 : x > y ? 1 : 0; return asc ? cmp : -cmp; });
          rows.forEach((row, i) => row.forEach((v, j) => { const rr = T().rows; while (rr.length < r + i) rr.push([]); rr[r + i - 1][c + j - 1] = v; })); touch(); return self; },
        isBlank: () => grid((i, j) => raw(i, j)).every(row => row.every(v => v === ''))
      };
      const px = new Proxy(self, { get(t, k) { if (k in t) { const v = t[k]; return typeof v === 'function' ? (...a) => { const r = v(...a); return r === t ? px : r; } : v; } if (typeof k === 'string' && NOOP.test(k)) return () => px; if (typeof k === 'symbol' || k === 'then' || k === 'toJSON') return undefined; throw new Error('Range.' + k + ' is not available on the EzerOS server yet.'); } });
      return px;
    }
    const a1 = s => {
      s = String(s).replace(/^.*!/, ''); const m = s.match(/^([A-Z]+)?(\d+)?(?::([A-Z]+)?(\d+)?)?$/i); if (!m) throw new Error('Range not found: ' + s);
      const c1 = m[1] ? colNum(m[1]) : 1, r1 = m[2] ? +m[2] : 1, c2 = m[3] ? colNum(m[3]) : m[4] ? Math.max(c1, lastCol()) : c1, r2 = m[4] ? +m[4] : (m[3] || !m[2]) ? Math.max(r1, lastRow(), 1) : r1;
      return range(r1, c1, r2 - r1 + 1, c2 - c1 + 1);
    };
    const sh = {
      getName: () => name, getSheetName: () => name, getSheetId: () => Math.abs([...key].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)),
      getParent: () => wb.app().openById(id || wb.mainId),
      setName: n => { n = String(n); const nk = wb.key(id, n); if (nk === key) return sh; if (wb.tab(nk)) throw new Error('A sheet with the name "' + n + '" already exists.');
        const t = T(); wb.drop(key); wb.tabs.set(nk, t); wb.dirty.add(nk); key = nk; name = n; return sh; },
      getRange: (a, b, c, d) => typeof a === 'string' ? a1(a) : range(a, b, c, d),
      getLastRow: lastRow, getLastColumn: lastCol,
      getMaxRows: () => Math.max(1000, T().rows.length), getMaxColumns: () => Math.max(26, lastCol()),
      getDataRange: () => range(1, 1, Math.max(1, lastRow()), Math.max(1, lastCol())),
      appendRow: row => { const r = lastRow() + 1; (row || []).forEach((v, j) => put(r, j + 1, v)); if (!(row || []).length) T().rows[r - 1] = T().rows[r - 1] || []; touch(); return sh; },
      deleteRow: r => sh.deleteRows(r, 1),
      deleteRows: (r, n) => { if (!(r >= 1)) throw new Error('Those rows are out of bounds.'); T().rows.splice(r - 1, n); shiftFmt(r, -n); touch(); return sh; },
      insertRowBefore: r => sh.insertRows(r, 1), insertRowAfter: r => sh.insertRows(r + 1, 1),
      insertRowsBefore: (r, n) => sh.insertRows(r, n), insertRowsAfter: (r, n) => sh.insertRows(r + 1, n),
      insertRows: (r, n) => { n = n || 1; const rows = T().rows; while (rows.length < r - 1) rows.push([]); rows.splice(r - 1, 0, ...Array.from({ length: n }, () => [])); shiftFmt(r, n); touch(); return sh; },
      clear: () => { T().rows = []; touch(); return sh; }, clearContents: () => { T().rows = []; touch(); return sh; },
      getFrozenRows: () => 1, getFrozenColumns: () => 0
    };
    function shiftFmt(at, by) {
      const f = T().fmt, next = {};
      Object.keys(f).forEach(k => { if (k.indexOf('t:') === 0) { const [, tr, tc] = k.split(':'), n = +tr; if (by < 0 && n >= at && n < at - by) return; next['t:' + (n >= at ? n + by : n) + ':' + tc] = f[k]; return; } const [rr, cc] = k.split(':'); if (rr === '*') { next[k] = f[k]; return; } const n = +rr; if (by < 0 && n >= at && n < at - by) return; next[(n >= at ? n + by : n) + ':' + cc] = f[k]; });
      T().fmt = next;
    }
    const spx = new Proxy(sh, { get(t, k) { if (k in t) { const v = t[k]; return typeof v === 'function' ? (...a) => { const r = v(...a); return r === t ? spx : r; } : v; } if (typeof k === 'string' && NOOP.test(k)) return () => spx; if (typeof k === 'symbol' || k === 'then' || k === 'toJSON') return undefined; throw new Error('Sheet.' + k + ' is not available on the EzerOS server yet.'); } });
    return spx;
  }
}

/** Storage kept in a plain object (tests, and imports before they are saved). */
export function memoryStorage(initial) {
  const data = Object.assign({}, initial || {});
  return { data, tabNames: () => Object.keys(data), read: k => data[k] ? JSON.parse(JSON.stringify(data[k])) : null, write: (k, v) => { data[k] = JSON.parse(JSON.stringify(v)); }, drop: k => { delete data[k]; } };
}
