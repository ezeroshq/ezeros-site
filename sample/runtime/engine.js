// Runs one request of the HUB code on the EzerOS server. Each request gets a fresh copy of the HUB code (like a Google
// run) over the church's warm data: the spreadsheet tabs, Script Properties and cache stay in memory between requests.
// If the request fails, or needs a Google-only service, nothing it changed is kept.
import { makeServices, NeedsGoogle } from './services.js';
import { makeHub } from '../dist/hub.mjs';
import { zonedDateClass } from './dates.js';

/**
 * church: { workbook, props, cache, tz, hubUrl, owner, saveProps(props) }
 * job(hub, ctx) does the work with the HUB's functions (hub.doGet, hub.doPost, hub.chatPoll, ...).
 * Returns { ok, value, error, needs: [Google services it tried], outbox: [emails to send], pushes: [phone app notifications], ms }
 */
export function runHub(church, viewer, job, opts) {
  const t0 = Date.now(), before = JSON.stringify(church.props);
  const ctx = { workbook: church.workbook, props: church.props, cache: church.cache, tz: church.tz, hubUrl: church.hubUrl, owner: church.owner, viewer: viewer || '' };
  const S = makeServices(ctx); S.G = {};
  if (church.overrides) Object.assign(S, church.overrides(ctx, church));
  ctx.services = S;   // the services this run uses (tests and server jobs)
  let value, error;
  // The HUB code's Date reads and writes local time in the church's time zone, like Apps Script (dates.js). It is the
  // global Date only while the HUB code runs; this part is synchronous, so nothing else sees it.
  const realDate = globalThis.Date; globalThis.Date = zonedDateClass(church.tz);
  try {
    const hub = makeHub(S); ctx.templates = S.templates;
    value = job(hub, ctx);
  } catch (e) { error = e; }
  finally { globalThis.Date = realDate; }
  const needs = ctx.needs.slice(), failed = !!error || (error instanceof NeedsGoogle);
  if (opts && opts.dryRun) {   // a rehearsal: which tabs would this change? Nothing is kept.
    const dirty = [...church.workbook.dirty]; church.workbook.rollback();
    const old = JSON.parse(before); Object.keys(church.props).forEach(k => delete church.props[k]); Object.assign(church.props, old);
    return { ok: !error, value, error: error ? String(error.message || error) : '', dirty, propsChanged: !!ctx.propsChanged, outbox: ctx.outbox || [], needs, needsGoogle: needs.length > 0, ms: Date.now() - t0 };
  }
  if (failed || (needs.length && church.strictGoogle)) {
    church.workbook.rollback();
    const old = JSON.parse(before); Object.keys(church.props).forEach(k => delete church.props[k]); Object.assign(church.props, old);
    return { ok: false, error: error ? String(error.message || error) : 'needs Google', needsGoogle: error instanceof NeedsGoogle || needs.length > 0, needs, outbox: [], ms: Date.now() - t0 };
  }
  const tabs = church.workbook.flush();
  if (ctx.propsChanged && church.saveProps) church.saveProps(church.props);
  return { ok: true, value, needs, outbox: ctx.outbox, pushes: ctx.pushes || [], tabsSaved: tabs, ms: Date.now() - t0 };
}

/** Settings go into Script Properties in 8,000-character pieces, exactly as the Google version keeps them. */
export function settingsProps(config) {
  const js = JSON.stringify(config), out = {};
  for (let i = 0, n = 0; i < js.length; i += 8000, n++) out['EZEROS_CONFIG_' + n] = js.slice(i, i + 8000);
  return out;
}
