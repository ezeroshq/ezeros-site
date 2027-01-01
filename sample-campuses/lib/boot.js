// Starts the sample HUB: the real HUB code runs here in the browser on a made-up church, freshly seeded each visit.
import { Workbook, memoryStorage } from '../../sample/runtime/sheets.js';
import { runHub, settingsProps } from '../../sample/runtime/engine.js';
import { sampleOverrides } from './fakes.js';
import { seedSample } from './seed-data.js';
import { lookNow, lookRestore, lookKeep } from './look.js';
import config from './config.js';
import sample from './sample.js';
import { VERSION } from '../../sample/dist/hub.mjs';
const ME = sample.me, KEY = sample.key;
const church = { workbook: new Workbook(memoryStorage(), { mainId: 'MAIN' }), props: Object.assign(settingsProps(config), { PW_SHEET: 'PWBOOK' }), cache: new Map(),
  tz: 'America/New_York', hubUrl: 'https://hub.sample/exec', owner: ME, overrides: sampleOverrides, calendar: [] };
const t0 = performance.now();
// A framed sample keeps what you change in this browser (Start Over clears it); the others are made up fresh on every page.
const KEEP = KEY + '_church', DAYS = 3 * 864e5;
let kept = null; if (sample.framed) try { kept = JSON.parse(localStorage.getItem(KEEP) || 'null'); if (!kept || kept.v !== VERSION || Date.now() - kept.at > DAYS) kept = null; } catch (e) { kept = null; }
if (kept) { Object.keys(church.props).forEach(k => delete church.props[k]); Object.assign(church.props, kept.props); church.workbook = new Workbook(memoryStorage(kept.data), { mainId: 'MAIN' }); church.calendar.push(...kept.cal); }
else seedSample(church, new Date());
const startedAt = kept ? kept.at : Date.now(), keepAll = () => { if (sample.framed) try { localStorage.setItem(KEEP, JSON.stringify({ v: VERSION, at: startedAt, props: church.props, data: church.workbook.storage.data, cal: church.calendar })); } catch (e) {} };
window.EZOVER = () => { try { Object.keys(localStorage).forEach(k => { if (k.indexOf(KEY) === 0 || k === 'ez_campus') localStorage.removeItem(k); }); } catch (e) {} location.reload(); };
// The sample is made up fresh on every page, but the visitor's look choices (photo, tabs, More order, light or dark and color)
// stay in their own browser so a switch sticks while they look around.
const LOOK = KEY + '_skinprefs'; let store = { getItem: () => null, setItem() {} }; try { store = localStorage || store; } catch (e) {}
lookRestore(church.props, store, LOOK);
const s = runHub(church, ME, hub => hub.apiSessionMake_(ME, Date.now()));
try { localStorage.setItem(KEY + '_s', s.value); localStorage.setItem(KEY + '_e', ME); localStorage.setItem(KEY + '_t', '1'); } catch (e) {}
console.log('Sample HUB ready in ' + Math.round(performance.now() - t0) + ' ms');
window.EZSAMPLE = church;
window.EZDOOR = (url, opts) => new Promise(ok => setTimeout(() => {
  let body = {}; try { body = JSON.parse(opts.body || '{}'); } catch (e) {}
  body.session = s.value;   // one made-up person: never depends on browser storage
  if (body.action === 'login') { ok(new Response(JSON.stringify({ ok: true, data: { session: s.value, email: ME, days: 30, tester: true } }))); return; }
  const was = lookNow(church.props), r = runHub(church, '', hub => hub.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  lookKeep(church.props, was, store, LOOK);
  if (body.action === 'run') keepAll();
  if (window.framedText && r.ok && body.action === 'page') { const j = JSON.parse(r.value); if (j.data && j.data.html) { j.data.html = window.framedText(j.data.html); r.value = JSON.stringify(j); } }
  ok(new Response(r.ok ? r.value : JSON.stringify({ ok: false, error: r.needsGoogle ? 'That part of the HUB is turned off in the sample.' : r.error })));
}, 30));
window.EZREADY_OK();
