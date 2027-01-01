// Stand-ins for the Google services the HUB code calls, so the same code runs on the EzerOS server.
//   Fast, local:   SpreadsheetApp (sheets.js), PropertiesService, CacheService, LockService, Utilities, Session,
//                  HtmlService, ContentService, ScriptApp (address and timers)
//   Sent later:    MailApp (queued, sent by the server after the answer goes back), EzPush (phone app notifications,
//                  queued the same way and sent by server/worker/push.js; Google has no EzPush)
//   Still Google:  UrlFetchApp, CalendarApp, DriveApp, Maps. While a church is moving over, a request that needs one
//                  of these is noted in ctx.needs and is handed to the church's Google version instead (worker.js).
import * as C from './crypto.js';
import { formatDate, parseDate } from './dates.js';

export class NeedsGoogle extends Error {
  constructor(what) { super(what + ' still runs on Google for now.'); this.name = 'NeedsGoogle'; this.what = what; }
}

/**
 * ctx: { workbook, props (object, saved by the caller), cache (Map, kept while warm), viewer, tz, hubUrl, outbox [],
 *        needs [], templates (filled in by the built hub), owner }
 */
export function makeServices(ctx) {
  ctx.needs = ctx.needs || []; ctx.outbox = ctx.outbox || []; ctx.pushes = ctx.pushes || []; ctx.propsChanged = false;
  const need = what => { ctx.needs.push(what); return new NeedsGoogle(what); };
  const google = what => new Proxy(function () {}, { get: (t, k) => (k === 'then' || typeof k === 'symbol') ? undefined : google(what + '.' + String(k)), apply: () => { throw need(what); } });

  // ── Script Properties ──
  const sp = {
    getProperty: k => (Object.prototype.hasOwnProperty.call(ctx.props, k) ? ctx.props[k] : null),
    getProperties: () => Object.assign({}, ctx.props),
    getKeys: () => Object.keys(ctx.props),
    setProperty: (k, v) => { ctx.props[k] = String(v); ctx.propsChanged = true; return sp; },
    setProperties: (o, deleteOthers) => { if (deleteOthers) Object.keys(ctx.props).forEach(k => delete ctx.props[k]); Object.keys(o || {}).forEach(k => { ctx.props[k] = String(o[k]); }); ctx.propsChanged = true; return sp; },
    deleteProperty: k => { delete ctx.props[k]; ctx.propsChanged = true; return sp; },
    deleteAllProperties: () => { Object.keys(ctx.props).forEach(k => delete ctx.props[k]); ctx.propsChanged = true; return sp; }
  };
  const PropertiesService = { getScriptProperties: () => sp, getUserProperties: () => sp, getDocumentProperties: () => sp };

  // ── Cache (kept in memory while the server is warm; like Google's, an entry can vanish early) ──
  const cache = ctx.cache || new Map(), now = () => Date.now();
  const sc = {
    get: k => { const e = cache.get(k); if (!e) return null; if (e.t < now()) { cache.delete(k); return null; } return e.v; },
    getAll: ks => { const o = {}; (ks || []).forEach(k => { const v = sc.get(k); if (v !== null) o[k] = v; }); return o; },
    put: (k, v, secs) => { v = String(v); if (v.length > 100 * 1024) throw new Error('Argument too large: value'); cache.set(k, { v, t: now() + Math.min(secs || 600, 21600) * 1000 }); },
    putAll: (o, secs) => Object.keys(o || {}).forEach(k => sc.put(k, o[k], secs)),
    remove: k => { cache.delete(k); }, removeAll: ks => (ks || []).forEach(k => cache.delete(k))
  };
  const CacheService = { getScriptCache: () => sc, getUserCache: () => sc, getDocumentCache: () => sc };

  // ── Locks: one church's requests already run one at a time on its server, so a lock is always free ──
  const lock = { waitLock: () => {}, tryLock: () => true, releaseLock: () => {}, hasLock: () => true };
  const LockService = { getScriptLock: () => lock, getUserLock: () => lock, getDocumentLock: () => lock };

  // ── Utilities ──
  const blob = (data, type, name) => {
    let bytes = typeof data === 'string' ? C.utf8(data) : Array.isArray(data) || ArrayBuffer.isView(data) ? C.unsigned(data) : C.utf8(String(data || ''));
    const b = { getBytes: () => C.signed(bytes), getDataAsString: () => C.fromUtf8(bytes), getContentType: () => type || 'text/plain', setContentType: t => { type = t; return b; },
      getName: () => name || null, setName: n => { name = n; return b; }, copyBlob: () => blob(bytes.slice(), type, name), setDataFromString: s => { bytes = C.utf8(s); return b; },
      getAs: t => { if (t === type) return b; throw need('Utilities.blob.getAs'); }, isGoogleType: () => false };
    return b;
  };
  const bytesOf = v => typeof v === 'string' ? C.utf8(v) : C.unsigned(v || []);
  const Utilities = {
    formatDate: (d, tz, pat) => formatDate(d, tz || ctx.tz, pat), parseDate: (s, tz, pat) => parseDate(s, tz || ctx.tz, pat),
    getUuid: () => crypto.randomUUID(),
    sleep: () => {},
    newBlob: blob,
    base64Encode: v => C.b64encode(bytesOf(v)), base64EncodeWebSafe: v => C.b64encode(bytesOf(v), true),
    base64Decode: s => C.signed(C.b64decode(s)), base64DecodeWebSafe: s => C.signed(C.b64decode(s)),
    computeDigest: (alg, v) => C.signed(alg === 'MD5' ? C.md5(bytesOf(v)) : alg === 'SHA_256' ? C.sha256(bytesOf(v)) : (() => { throw need('Utilities.computeDigest ' + alg); })()),
    computeHmacSha256Signature: (v, key) => C.signed(C.hmacSha256(bytesOf(v), bytesOf(key))),
    DigestAlgorithm: { MD5: 'MD5', SHA_256: 'SHA_256', SHA_1: 'SHA_1', SHA_512: 'SHA_512' },
    Charset: { UTF_8: 'UTF_8' },
    jsonStringify: JSON.stringify, jsonParse: JSON.parse,
    formatString: (f, ...a) => { let i = 0; return String(f).replace(/%[sd]/g, () => String(a[i++])); },
    zip: () => { throw need('Utilities.zip'); }, unzip: () => { throw need('Utilities.unzip'); }
  };

  // ── Who is asking ──
  const Session = {
    getActiveUser: () => ({ getEmail: () => ctx.viewer || '' }), getEffectiveUser: () => ({ getEmail: () => ctx.owner || '' }),
    getScriptTimeZone: () => ctx.tz, getTemporaryActiveUserKey: () => C.b64encode(C.sha256(C.utf8(ctx.viewer || '')), true)
  };

  // ── Pages ──
  const output = html => { const o = { getContent: () => html, setContent: h => { html = h; return o; }, append: h => { html += h; return o; },
    setTitle: t => { o.title = t; return o; }, getTitle: () => o.title || '', addMetaTag: () => o, setXFrameOptionsMode: () => o, setFaviconUrl: () => o,
    setSandboxMode: () => o, setWidth: () => o, setHeight: () => o, getBlob: () => blob(html, 'text/html'), asTemplate: () => template(null, html) }; return o; };
  function template(name) {
    const t = { evaluate: () => { const f = ctx.templates && ctx.templates.compiled[name]; if (!f) throw new Error('No HTML file named ' + name); return output(f(t)); },
      getCode: () => '', getRawContent: () => (ctx.templates.raw[name] || '') };
    return t;
  }
  const HtmlService = {
    createHtmlOutput: h => output(h === undefined ? '' : (h && h.getDataAsString ? h.getDataAsString() : String(h))),
    createHtmlOutputFromFile: name => { const r = ctx.templates && ctx.templates.raw[String(name)]; if (r === undefined) throw new Error('No HTML file named ' + name); return output(r); },
    createTemplateFromFile: name => template(String(name)),
    createTemplate: () => { throw new Error('HtmlService.createTemplate is not available on the EzerOS server.'); },
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' }, SandboxMode: { IFRAME: 'IFRAME', NATIVE: 'NATIVE' }
  };
  const ContentService = {
    createTextOutput: s => { let mime = 'text/plain'; const o = { getContent: () => String(s), setContent: x => { s = x; return o; }, setMimeType: m => { mime = m; return o; }, getMimeType: () => mime, downloadAsFile: () => o }; return o; },
    MimeType: { JSON: 'application/json', TEXT: 'text/plain', CSV: 'text/csv', JAVASCRIPT: 'application/javascript', ICAL: 'text/calendar' }
  };

  // ── Address and timers (the server runs the HUB's timers itself, from its schedule) ──
  const triggersOf = () => { try { return JSON.parse(ctx.props.__EZ_TRIGGERS__ || '[]'); } catch (e) { return []; } };
  const trigObj = t => ({ getHandlerFunction: () => t.fn, getUniqueId: () => t.id, getTriggerSource: () => 'CLOCK', getEventType: () => 'CLOCK' });
  const ScriptApp = {
    getService: () => ({ getUrl: () => ctx.hubUrl || '' }),
    getScriptId: () => 'ezeros-server',
    getProjectTriggers: () => triggersOf().map(trigObj),
    deleteTrigger: t => { sp.setProperty('__EZ_TRIGGERS__', JSON.stringify(triggersOf().filter(x => x.id !== t.getUniqueId()))); },
    newTrigger: fn => { const spec = { id: crypto.randomUUID(), fn: String(fn) }; const b = new Proxy({}, { get: (o, k) => k === 'create' ? () => { sp.setProperty('__EZ_TRIGGERS__', JSON.stringify(triggersOf().concat(spec))); return trigObj(spec); } : (...a) => { spec[k] = a.length <= 1 ? a[0] : a; return b; } }); return b; },
    getOAuthToken: () => { throw need('ScriptApp.getOAuthToken'); },
    WeekDay: { MONDAY: 'MONDAY', TUESDAY: 'TUESDAY', WEDNESDAY: 'WEDNESDAY', THURSDAY: 'THURSDAY', FRIDAY: 'FRIDAY', SATURDAY: 'SATURDAY', SUNDAY: 'SUNDAY' },
    AuthMode: { FULL: 'FULL', NONE: 'NONE' }, getAuthorizationInfo: () => ({ getAuthorizationStatus: () => 'NOT_REQUIRED' }), AuthorizationStatus: { REQUIRED: 'REQUIRED', NOT_REQUIRED: 'NOT_REQUIRED' }
  };

  // ── Mail: queued, sent right after the answer goes back ──
  const MailApp = {
    sendEmail: (a, b, c, d) => { const m = typeof a === 'object' ? Object.assign({}, a) : Object.assign({ to: a, subject: b, body: c }, d || {}); ctx.outbox.push(m); },
    getRemainingDailyQuota: () => 1000
  };

  // ── Phone app notifications (Push.gs): queued like mail. Only the phone's address and badge count go along (no message bodies). ──
  const EzPush = {
    send: m => { if (m && (m.native === 'apns' || m.native === 'fcm') && m.token) ctx.pushes.push({ native: m.native, token: String(m.token), count: Math.max(0, Math.min(999, Number(m.count) || 0)) }); }
  };

  const Logger = { log: (...a) => { (ctx.log || (ctx.log = [])).push(a.map(String).join(' ')); }, clear: () => {}, getLog: () => (ctx.log || []).join('\n') };
  const MimeType = { GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet', GOOGLE_DOCS: 'application/vnd.google-apps.document', PDF: 'application/pdf', PNG: 'image/png', JPEG: 'image/jpeg', PLAIN_TEXT: 'text/plain', HTML: 'text/html', CSV: 'text/csv', FOLDER: 'application/vnd.google-apps.folder', MICROSOFT_WORD: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

  return {
    SpreadsheetApp: ctx.workbook.app(), PropertiesService, CacheService, LockService, Utilities, Session, HtmlService, ContentService, ScriptApp, MailApp, EzPush, Logger, MimeType,
    UrlFetchApp: google('UrlFetchApp'), CalendarApp: google('CalendarApp'), DriveApp: google('DriveApp'), Maps: google('Maps'), GmailApp: google('GmailApp'),
    DocumentApp: google('DocumentApp'), Drive: google('Drive'), Calendar: google('Calendar'), AdminDirectory: google('AdminDirectory'), People: google('People')
  };
}
