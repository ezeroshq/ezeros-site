// EzerOS nightly audit: opens every HUB page as every person (phone and computer width) and reports problems.
// Paste into a tab on ezeros.com (same origin as the app, signed in to the app so localStorage has the session).
//   await ezAudit.run({ widths: ['phone','computer'], people: null /* all */, pages: null /* all */, workers: 5 })
//   ezAudit.report()        → plain text, problems grouped by page and person
//   ezAudit.numbers()       → the figures read from each page, for cross-checks (budget, PTO, receipts)
// Nothing here changes data: every page is opened with "as" (View as, look only), which the server refuses to write with.
(function () {
  var CHURCH = 'bethelchurch';
  var APP = '/' + CHURCH + '-app.html';
  var PAGES = ['home', 'pto', 'receipts', 'leadercard', 'timeoff', 'dayoff', 'reimb', 'budget', 'cashflow', 'board', 'staff',
    'settings', 'employment', 'prayer', 'care', 'huddle', 'org', 'myhours', 'hours', 'policies', 'handbook', 'hbsign', 'hbtrack',
    'help', 'fix', 'thermo', 'tsched', 'bcard', 'mybday', 'strikes', 'amexpolicy', 'alcohol', 'alcoholref', 'ask', 'links', 'cal', 'look',
    'projects', 'request', 'week', 'feedback', 'outwhy', 'chat', 'passwords', 'usage', 'campusform'];   // keep in step with API_PAGES in Api.gs
  var WIDTH = { phone: 390, computer: 1280 };
  var BAD = [
    [/Not available in the app/i, 'not available in the app'],
    [/Something went wrong/i, 'something went wrong'],
    [/That page is not in the app/i, 'page not in the app'],
    [/\b(ReferenceError|TypeError|SyntaxError|RangeError)\b|is not defined\b|Cannot read propert/i, 'script error'],
    [/\bNaN\b/, 'NaN shown'],
    [/\bundefined\b/, '"undefined" shown'],
    [/\[object Object\]/, '[object Object] shown'],
    [/Exception:|Service invoked too many times|exceeded maximum execution time/i, 'server error'],
    [/Please sign in again/i, 'signed out'],
    [/Couldn.t reach the HUB|Well, that didn.t work/i, 'HUB unreachable']
  ];
  var STUCK = /Updating…|Loading…|Saving…/;
  var state = { results: [], numbers: {} };

  function session() { return localStorage.getItem('ez_' + CHURCH + '_s'); }
  var appUrl = null;
  async function door() {
    if (appUrl) return appUrl;
    var html = await fetch(APP).then(function (r) { return r.text(); });
    appUrl = (html.match(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/) || [])[0];
    return appUrl;
  }
  async function call(body) {
    var r = await fetch(await door(), { method: 'POST', body: JSON.stringify(Object.assign({ session: session() }, body)) });
    var t = await r.text(); try { return JSON.parse(t); } catch (e) { return { ok: false, error: 'not JSON: ' + t.slice(0, 80) }; }
  }
  async function people() {
    var r = await call({ action: 'run', args: { fn: 'viewAsList', args: [] } });
    if (!r.ok) throw new Error('viewAsList: ' + r.error);
    var out = [], seen = {};
    Object.keys(r.data).forEach(function (role) { r.data[role].forEach(function (p) { if (!seen[p.email]) { seen[p.email] = 1; out.push({ email: p.email, name: p.name, role: role }); } }); });
    return out;
  }

  // Every same-origin document in the frame, the frame itself first.
  function docs(win) {
    var out = [];
    (function walk(w) {
      var d; try { d = w.document; } catch (e) { return; }
      if (!d || !d.body) return; out.push(d);
      for (var i = 0; i < w.frames.length; i++) walk(w.frames[i]);
    })(win);
    return out;
  }
  function body(t) { return String(t || '').replace(/^\s*Viewing as [^\n]*\n(?:Look only\n)?(?:Switch\n)?(?:Exit\n)?/, '').trim(); }
  function textOf(win) { return docs(win).map(function (d) { return d.body.innerText || ''; }).join('\n'); }
  // "Updating…" style badges that can actually be seen (innerText also counts ones faded to opacity 0).
  function stuckShown(win) {
    var hit = '';
    docs(win).forEach(function (d) {
      var w = d.defaultView, els = d.body.querySelectorAll('*');
      for (var i = 0; i < els.length && !hit; i++) {
        var el = els[i]; if (el.children.length || !STUCK.test(el.textContent) || el.tagName === 'SCRIPT') continue;
        var o = 1, n = el; while (n && n.nodeType === 1) { var cs = w.getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden') { o = 0; break; } o *= parseFloat(cs.opacity); n = n.parentElement; }
        if (o > 0.1 && el.getBoundingClientRect().width) hit = el.textContent.match(STUCK)[0];
      }
    });
    return hit;
  }

  // Things wider than the screen: page scroll, and visible boxes poking past the right edge (unless inside a scroller).
  function overflow(d) {
    var w = d.defaultView, vw = w.innerWidth, probs = [];
    if (d.documentElement.scrollWidth > vw + 1) probs.push('page scrolls sideways (' + d.documentElement.scrollWidth + 'px in ' + vw + 'px)');
    var els = d.body.querySelectorAll('*'), n = 0;
    for (var i = 0; i < els.length && n < 4; i++) {
      var el = els[i], r = el.getBoundingClientRect();
      if (!r.width || r.right <= vw + 2 || r.left >= vw) continue;
      var cs = w.getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed' && cs.opacity === '0') continue;
      var p = el.parentElement, scroller = false;
      while (p && p !== d.body) { var pc = w.getComputedStyle(p); if (/(auto|scroll|hidden)/.test(pc.overflowX)) { scroller = true; break; } p = p.parentElement; }
      if (scroller) continue;
      if (el.children.length && Array.prototype.some.call(el.children, function (c) { return c.getBoundingClientRect().right > vw + 2; })) continue;   // report the deepest box
      probs.push('wider than screen: <' + el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + '> "' + (el.innerText || '').trim().slice(0, 40) + '" ends at ' + Math.round(r.right) + 'px');
      n++;
    }
    return probs;
  }

  // Figures each page shows, by label, so the same number can be compared across places.
  function figures(text) {
    var out = {}, m, re;
    // "0 of 20 PTO days left" is 0 left, not 20
    re = /(\d+(?:\.\d+)?)(?:\s+of\s+\d+)?\s*\n?\s*(Sundays off left|Sundays off used|Wednesdays off left|days? left|hours? left|PTO days left|vacation days left)/gi;
    // the person's own card comes first; supervisors' cards then list their team, so keep the first figure (Dec 10)
    while ((m = re.exec(text))) if (!(m[2].toLowerCase() in out)) out[m[2].toLowerCase()] = m[1];
    re = /(\d+)\s+(missing receipts?|receipts? missing|need(?:s)? a receipt)/gi;
    while ((m = re.exec(text))) out['missing receipts'] = m[1];
    re = /\$([\d,]+(?:\.\d\d)?)\s*\n?\s*(spent|left|remaining|of \$[\d,]+)/gi;
    while ((m = re.exec(text))) out['$ ' + m[2].toLowerCase()] = (out['$ ' + m[2].toLowerCase()] ? out['$ ' + m[2].toLowerCase()] + ' | ' : '') + m[1];
    return out;
  }

  function open(page, who, width) {
    return new Promise(function (resolve) {
      var f = document.createElement('iframe'), px = WIDTH[width];
      f.style.cssText = 'position:fixed;left:-' + (px + 50) + 'px;top:0;width:' + px + 'px;height:844px;border:0;background:#fff';
      f.src = APP + '?page=' + page + (width === 'phone' ? '&m=1' : '') + '&as=' + encodeURIComponent(who);
      var errs = [];
      document.body.appendChild(f);
      var t0 = Date.now(), quiet = 0, last = '';
      var iv = setInterval(function () {
        try { if (f.contentWindow && !f.contentWindow.__ezHooked) { f.contentWindow.__ezHooked = 1; f.contentWindow.addEventListener('error', function (e) { errs.push(String(e.message)); }); } } catch (e) {}
        var txt = ''; try { txt = textOf(f.contentWindow); } catch (e) {}
        // The "Viewing as … Look only · Switch · Exit" bar is there before the page draws: it doesn't count as content.
        quiet = (txt === last && body(txt).length > 0) ? quiet + 1 : 0; last = txt;
        var el = Date.now() - t0;
        // A short page ("This page is for the Board of Directors.") settles after 8 quiet seconds instead of timing out (Dec 10).
        if ((el > 5000 && quiet >= (body(txt).length > 40 ? 3 : 8) && !stuckShown(f.contentWindow)) || el > 30000) { clearInterval(iv); resolve({ frame: f, text: txt, ms: el, errors: errs }); }
      }, 1000);
    });
  }

  async function check(page, person, width) {
    var o = await open(page, person.email, width), probs = [];
    BAD.forEach(function (b) { if (b[0].test(o.text)) probs.push(b[1] + ': "' + (o.text.match(new RegExp('.{0,40}' + b[0].source + '.{0,40}', b[0].flags)) || [''])[0].replace(/\s+/g, ' ').trim() + '"'); });
    var st = ''; try { st = stuckShown(o.frame.contentWindow); } catch (e) {}
    if (st) probs.push('stuck: "' + st + '" still showing after ' + Math.round(o.ms / 1000) + 's');
    o.errors.forEach(function (e) { probs.push('script error: ' + e); });
    try { docs(o.frame.contentWindow).forEach(function (d) { probs = probs.concat(overflow(d)); }); } catch (e) {}
    if (body(o.text).length < 60) probs.push('blank page');
    state.numbers[person.email] = state.numbers[person.email] || {};
    state.numbers[person.email][page + '/' + width] = figures(o.text);
    state.results.push({ page: page, who: person.email, role: person.role, width: width, problems: probs, ms: o.ms, text: o.text.slice(0, 4000) });
    o.frame.remove();
  }

  async function run(opt) {
    opt = opt || {};
    var who = await people();
    if (opt.people) who = who.filter(function (p) { return opt.people.some(function (x) { return p.email.indexOf(x) === 0; }); });
    var pages = opt.pages || PAGES, widths = opt.widths || ['phone', 'computer'], jobs = [];
    who.forEach(function (p) { pages.forEach(function (pg) { widths.forEach(function (w) { jobs.push([pg, p, w]); }); }); });
    state.total = jobs.length; state.done = 0; state.running = true;
    async function worker() { while (jobs.length) { if (state.done % 50 === 49 && !(await alive())) { state.stopped = 'app door stopped answering after ' + state.done + ' views'; jobs.length = 0; break; } var j = jobs.shift(); try { await check(j[0], j[1], j[2]); } catch (e) { state.results.push({ page: j[0], who: j[1].email, width: j[2], problems: ['audit error: ' + e.message] }); } state.done++; } }
    var ws = []; for (var i = 0; i < (opt.workers || 4); i++) ws.push(worker());
    await Promise.all(ws); state.running = false;
    return report();
  }

  function report() {
    var by = {};
    state.results.filter(function (r) { return r.problems.length; }).forEach(function (r) {
      r.problems.forEach(function (p) { var k = r.page + ' · ' + p; (by[k] = by[k] || []).push(r.who.split('@')[0] + '/' + r.width[0]); });
    });
    var keys = Object.keys(by).sort();
    return 'EzerOS audit: ' + state.results.length + ' page views, ' + keys.length + ' distinct problems' + (state.stopped ? ' (STOPPED: ' + state.stopped + ')' : '') + '\n' +
      keys.map(function (k) { return '- ' + k + '  [' + by[k].join(', ') + ']'; }).join('\n');
  }

  // Stop early when the app door stops answering (a broken deployment), so one outage is not reported 700 times.
  async function alive() { try { var r = await call({ action: 'health' }); return r.ok ? r.version : ''; } catch (e) { return ''; } }
  window.ezAudit = { run: run, report: report, numbers: function () { return state.numbers; }, state: state, call: call, open: open, people: people, PAGES: PAGES };
})();
