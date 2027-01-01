// Fills the sample church with believable activity, through the HUB's own functions, with dates around today.
// Runs in the browser each time the sample loads (so dates are always current) and in Node for tests.
import { runHub, settingsProps } from '../../sample/runtime/engine.js';
const D = '@cedarhill.church', E = k => k + D;
const ymd = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const fri = (d, wk) => { const x = new Date(d); x.setDate(x.getDate() + ((5 - x.getDay() + 7) % 7) + 7 * (wk || 0)); return ymd(x, 0); };

// A weekday n days out (n weekdays long when b is given), so a made-up day off never lands on a weekend.
const wk = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); while (x.getDay() === 0 || x.getDay() === 6) x.setDate(x.getDate() + 1); return ymd(x, 0); };
const sun = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); while (x.getDay()) x.setDate(x.getDate() + 1); return ymd(x, 0); };
/** What the church is getting ready for, so the sample never shows Christmas in March. */
export function season(now) {
  const m = now.getMonth();
  return m >= 9 ? { t: 'Christmas Eve', order: 'Order candles and holders' } : m < 4 ? { t: 'Easter', order: 'Order lilies for the stage' } : { t: 'Fall Kickoff', order: 'Order name tags and signs' };
}

/** Time-off balances for this year and next, so the sample keeps working after the years typed in config.json. */
function rollYears(church, now) {
  const P = church.props, K = Object.keys(P).filter(k => /^EZEROS_CONFIG_\d+$/.test(k)).sort((a, b) => a.slice(14) - b.slice(14)), c = JSON.parse(K.map(k => P[k]).join('')), L = c.pto_seed || [], y = now.getFullYear(), first = L[0] && L[0][0];
  [y, y + 1].forEach(n => { if (L.length && !L.some(r => r[0] === String(n))) c.pto_seed = (c.pto_seed || []).concat(L.filter(r => r[0] === first).map(r => [String(n), r[1], r[2], r[3], 0, 0])); });
  K.forEach(k => { delete P[k]; }); Object.assign(P, settingsProps(c));
}

export function seedSample(church, now) {
  now = now || new Date();
  rollYears(church, now);
  const S = season(now);
  const log = [];
  const as = (who, job) => { const r = runHub(church, E(who), (hub, ctx) => { if (hub.EZ_AS_) hub.EZ_AS_.email = E(who); return job(hub, ctx); }); if (!r.ok) log.push(who + ': ' + r.error); return r.value; };
  delete church.props.SHEET_ID;
  as('sam', hub => hub.ezSetupChurch());

  // Time off: approved and waiting requests (approval puts them on the staff out calendar)
  const reqs = [['erin', 'pto', 3, 4], ['ben', 'pto', 8, 9], ['dana', 'pto', 13, 14], ['tom', 'pto', 6, 6], ['luis', 'pto', 11, 12], ['marcus', 'pto', 15, 15], ['priya', 'pto', 20, 22], ['grace', 'sunday', 3, 3]];
  reqs.forEach(([who, type, a, b]) => as(who, hub => { try { hub.leaveRequest({ type: type, start: type === 'sunday' ? sun(now, a) : wk(now, a), end: type === 'sunday' ? sun(now, a) : wk(now, b), note: '' }); } catch (e) { log.push('leave ' + who + ': ' + e.message); } }));
  const approve = who => as(who, hub => { hub.leaveRequests_().filter(r => r.status === 'Pending' && r.email !== E(who)).forEach(r => { try { hub.leaveDecide(r.id, true, ''); } catch (e) {} }); });
  approve('dana'); approve('sam');
  // Office closed days (Settings → closed days) and birthdays come from the HUB's own settings tools
  as('sam', hub => { const y = now.getFullYear(), m = now.getMonth(); try { if (m === 11) hub.settingsClosedAdd(y + '-12-24', y + '-12-31', 'Christmas Break'); else hub.settingsClosedAdd(ymd(now, 18), ymd(now, 18), 'Staff Retreat'); } catch (e) { log.push('closed: ' + e.message); } });

  // Projects: boards come from setup; projects and items as the people who own them
  as('sam', hub => {
    const d = hub.projData(), b = n => (d.boards.find(x => new RegExp(n, 'i').test(x.name)) || {}).id;
    const mk = (board, title, items) => { if (!board) return; hub.projAddProject(board, title, '', ''); const p = hub.projData().projects.filter(x => x.title === title || x.name === title).pop(); if (!p) return;
      items.forEach(([t, who, due, done]) => { try { hub.projAddStep(p.id, t, E(who), due); } catch (e) {} }); };
    mk(b('All Staff'), S.t + ' Services', [[S.order, 'tom', ymd(now, 2)], ['Volunteer schedule', 'dana', ymd(now, 4)], ['Print programs', 'priya', ymd(now, 8)], ['Band run-through', 'erin', ymd(now, 12)], ['Childcare check-in', 'sam', ymd(now, 10)]]);
    mk(b('Admin|Operations'), 'Fellowship Hall Chairs', [['Get three quotes', 'tom', ymd(now, -3)], ['Budget approval', 'sam', ymd(now, 5)], ['Order and deliver', 'tom', ymd(now, 30)]]);
    mk(b('Admin|Operations'), 'Lobby Refresh', [['Fix lobby door closer', 'tom', fri(now)], ['New welcome table signs', 'sam', ymd(now, 20)]]);
    mk(b('Comm'), S.t + ' Promo', [['Invite cards', 'priya', ymd(now, -6)], ['Social posts', 'kayla', ymd(now, 3)], ['Lobby slides', 'kayla', ymd(now, 5)], ['Email blast', 'sam', ymd(now, 9)]]);
    mk(b('Family'), 'Men’s Breakfast', [['Book the speaker', 'ben', ymd(now, -2)], ['Order food', 'ben', ymd(now, 26)], ['Sign-up link', 'priya', ymd(now, 6)]]);
    mk(b('Young|Youth|Kids'), 'Youth Winter Retreat', [['Camp deposit', 'luis', ymd(now, -10)], ['Permission forms', 'luis', ymd(now, 10)], ['Book the bus', 'sam', ymd(now, 36)]]);
  });

  // Chat: a few channels and messages
  as('sam', hub => { try { const h = hub.chatHome(); const ch = n => (h.channels.find(c => new RegExp(n, 'i').test(c.name)) || {}).id;
    const all = ch('all-staff|all staff|^central$'); if (all) {
      as('dana', x => x.chatSend(all, 'Morning, team! The ' + S.t + ' volunteer schedule is posted in Projects.'));
      as('tom', x => x.chatSend(all, 'Heads up: the parking lot gets restriped Thursday after lunch.'));
      as('priya', x => x.chatSend(all, 'Lobby slides are ready for review. Link is in Comms Requests.'));
      as('sam', x => x.chatSend(all, 'Thanks, Priya! They look great.')); } } catch (e) { log.push('chat: ' + e.message); } });

  // Chat: Sam is in the ministry channels too, and has a direct message
  as('sam', hub => { try { const h = hub.chatHome(); (h.browse || []).forEach(c => { try { hub.chatJoin(c.id); } catch (e) {} });
    const dm = hub.chatDM([E('dana')]); const id = dm && (dm.id || (dm.channel && dm.channel.id)); if (id) as('dana', x => x.chatSend(id, 'Can you look at the seniors lunch budget when you get a sec?')); } catch (e) { log.push('chat2: ' + e.message); } });
  // Org chart
  as('sam', hub => { try { hub.orgSave([
    { id: 'lead', role: 'Lead Pastor', name: 'Dana Price', to: '' }, { id: 'exec', role: 'Executive Pastor', name: 'Sam Carter', to: 'lead', exec: true },
    { id: 'wor', role: 'Worship Pastor', name: 'Erin Cole', to: 'lead' }, { id: 'fam', role: 'Family Pastor', name: 'Ben Walsh', to: 'lead' }, { id: 'grp', role: 'Groups Pastor', name: 'Marcus Lee', to: 'lead' },
    { id: 'ops', role: 'Facilities & Operations', name: 'Tom Walsh', to: 'exec' }, { id: 'com', role: 'Communications', name: 'Priya Shah', to: 'exec' },
    { id: 'yth', role: 'Youth Pastor', name: 'Luis Ortega', to: 'grp' }, { id: 'crt', role: 'Creative Assistant', name: 'Kayla Brooks', to: 'com' }, { id: 'wl', role: 'Worship Leader', name: 'Grace Kim', to: 'wor' }]); } catch (e) { log.push('org: ' + e.message); } });

  // Prayer and pastoral care
  as('erin', hub => { try { hub.prayerPost('Pray for our worship team as we prepare for ' + S.t + '.'); } catch (e) { log.push('prayer: ' + e.message); } });
  as('luis', hub => { try { hub.prayerPost('Our students heading to the winter retreat, safe travel and open hearts.'); } catch (e) {} });

  // Pastoral care (made-up people)
  as('sam', hub => { try { hub.careAdd({ name: 'The Rivera family', note: 'New baby on the way. Meal train starting next week.', assigned: [E('ben')] }); hub.careAdd({ name: 'Dorothy Hale', note: 'Recovering from knee surgery. Would love a visit.', assigned: [E('dana')] }); } catch (e) { log.push('care: ' + e.message); } });

  // Missing receipts on church cards
  as('sam', hub => { try { const sh = hub.ss_().getSheetByName('Missing Receipts'); [[-2, 'Hobby Lobby', 63.12, 'sam'], [-5, 'Costco', 142.37, 'sam'], [-8, 'Planning Center', 49, 'sam'], [-4, 'Amazon', 86.4, 'tom'], [-9, 'Chick-fil-A', 54.2, 'luis']]
    .forEach(([d, m, a, who], i) => sh.appendRow(['S' + i, ymd(now, d), m, a, '', '', E(who), new Date(), 'Missing'])); } catch (e) { log.push('receipts: ' + e.message); } });

  as('sam', hub => { try { const b = n => (hub.projData().boards.find(x => new RegExp(n, 'i').test(x.name)) || {}).id;
      const mk = (board, title, cp, items) => { hub.projAddProject(board, title, '', '', cp); const p = hub.projData().projects.filter(x => x.title === title).pop(); items.forEach(([t, who, due]) => hub.projAddStep(p.id, t, E(who), due)); };
      mk(b('Admin|Operations'), 'Sound Booth Rebuild', ['northside'], [['Measure the platform', 'erin', ymd(now, 6)], ['Order the desk', 'kayla', ymd(now, 14)]]);
      mk(b('Admin|Operations'), 'Kids Check-In Desk', ['riverside'], [['Pick the spot', 'marcus', ymd(now, 5)], ['Run power and Wi-Fi', 'tom', ymd(now, 12)]]);
      mk(b('Comm'), 'Riverside Easter Invites', ['riverside'], [['Draft the card', 'grace', ymd(now, 18)], ['Print 500', 'priya', ymd(now, 30)]]);
      mk(b('All Staff'), 'Northside Work Day', ['northside'], [['Bring gloves and rakes', 'luis', ymd(now, 17)], ['Lunch for the crew', 'erin', ymd(now, 17)]]);
      const T = { [S.t + ' Services']: 'all', [S.t + ' Promo']: 'all', 'Fellowship Hall Chairs': ['downtown'], 'Lobby Refresh': ['downtown'], 'Men’s Breakfast': ['downtown'], 'Youth Winter Retreat': ['northside', 'riverside'] };
      hub.projData().projects.forEach(p => { if (T[p.title]) hub.projSetCampus(p.id, T[p.title]); }); } catch (e) { log.push('proj campus: ' + e.message); } });
  const post = (who, o) => as(who, hub => { try { hub.centralPost(o); } catch (e) { log.push('central: ' + e.message); } }), hand = (who, re) => as(who, hub => { try { const r = hub.centralRows_().find(x => re.test(x.text)); if (r) hub.centralHand(r.id); } catch (e) { log.push('hand: ' + e.message); } });
  post('erin', { kind: 'win', text: 'First full worship team since May', campus: 'northside' }); post('marcus', { kind: 'win', text: 'Three baptisms on Sunday!', campus: 'riverside' });
  post('grace', { kind: 'ask', text: 'Could we borrow 40 folding chairs?', when: 'Next weekend', campus: 'riverside' }); post('kayla', { kind: 'ask', text: 'Can anyone run sound Sunday?', when: 'Sunday, 9 AM', campus: 'northside' });
  ['dana', 'tom', 'priya', 'luis'].forEach(w => hand(w, /baptisms/)); ['dana', 'ben'].forEach(w => hand(w, /worship team/)); hand('tom', /chairs/);
  // Finances by campus: January to November, saved through the same uploads an admin uses. Every number and store is made up.
  as('sam', hub => { try {
    const A = [.45, .32, .23], C = ['downtown', 'northside', 'riverside'], all = n => C.map((c, i) => [c, A[i] * (1 - n)]).concat(n ? [['shared', n]] : []), sh = [['shared', 1]], r2 = n => Math.round(n * 100) / 100;
    const S = { 5000: all(0), 5100: all(0), 5110: all(0), 5115: [['northside', .5], ['riverside', .5]], 5200: all(0), 5300: all(0), 5400: all(0), 5410: all(0), 5420: [['downtown', 1]], 5500: sh, 5510: sh, 5600: sh, 5700: [['downtown', .4], ['northside', .38], ['riverside', .22]], 5800: sh, 5900: all(.5), 6000: all(0), 6100: all(0), 6200: sh };
    const only = { 5500: [11], 5510: [3, 4], 5115: [2, 10] }, stores = { 5000: ['November Payroll'], 5100: ['Paper Barn', 'Craft Corner'], 5110: ['Pizza Stop', 'Lanes & Games'], 5200: ['Mug Shop'], 5300: ['Book Nook'], 5400: ['Breakfast House'], 5410: ['Tea & Table'], 5420: ['Garden Cafe'], 5500: ['Candle Company'], 5600: ['Church Software Co.'], 5700: ['Sound Supply', 'String Shop'], 5800: ['Missions Partner'], 5900: ['Print House', 'Office Barn'], 6000: ['Hill Hardware', 'Lawn Crew'], 6100: ['City Power', 'City Water'], 6200: ['Pastor Discretionary'] };
    // Charges QuickBooks had no location for: the first four are on someone's card, the rest wait to be sorted
    const loose = [['5900', 'Print House', 186.4, 'Priya Shah', 4], ['6000', 'Hill Hardware', 94.17, 'Tom Walsh', 6], ['5700', 'String Shop', 61.25, 'Priya Shah', 9], ['5700', 'Sound Supply', 128, 'Tom Walsh', 17], ['5900', 'Office Barn', 73.9, 'Sam Carter', 11], ['5900', 'Office Barn', 48.35, 'Sam Carter', 20], ['5100', 'Craft Corner', 112.6, '', 13], ['5110', 'Pizza Stop', 146.75, '', 18], ['6000', 'Lawn Crew', 240, '', 21], ['5410', 'Tea & Table', 58.3, '', 24]];
    const L = hub.budgetLines_(), rows = [], tx = [], wig = (i, m) => 1 + (((i * 7 + m * 5) % 9) - 4) / 40, nm = c => (L.find(l => l.code === c) || {}).name;
    for (let m = 1; m <= 11; m++) { const mk = '2026-' + ('0' + m).slice(-2);
      L.forEach((l, i) => { const o = only[l.code], n = o ? o.length : 12; if (o && o.indexOf(m) < 0) return;
        (S[l.code] || sh).forEach(([c, p], j) => { const a = r2(l.annual / n * p * wig(l.code === '5000' ? 0 : i + j, m) * (c === 'riverside' && l.code === '5110' ? 1.25 : .97)); rows.push({ month: mk, kind: 'expense', code: l.code, name: l.name, amount: a, parent: '', campus: c });
          if (m === 11) { const v = stores[l.code] || [l.name], h = v.length > 1 ? r2(a * .6) : a; v.forEach((n, k) => tx.push({ date: mk + '-' + ('0' + (3 + (i * 3 + j * 5 + k * 9) % 25)).slice(-2), code: l.code, account: l.name, name: n, desc: '', amount: k ? r2(a - h) : h, campus: c, split: 'Checking' })); } }); });
      [['4000', 'Sunday Offering', [['downtown', 21400], ['northside', 14100], ['riverside', 9300]]], ['4010', 'Online Giving', [['shared', 1900]]]].forEach(([code, n, P]) => P.forEach(([c, a], j) => rows.push({ month: mk, kind: 'income', code: code, name: n, amount: r2(a * wig(j + 3, m)), parent: '', campus: c }))); }
    loose.forEach(([code, n, a, who, d]) => { const date = '2026-11-' + ('0' + d).slice(-2); rows.push({ month: '2026-11', kind: 'expense', code: code, name: nm(code), amount: a, parent: '', campus: '' }); tx.push({ date: date, code: code, account: nm(code), name: n, desc: '', amount: a, campus: '', split: who ? 'American Express' : 'Checking' }); });
    hub.budgetSaveActuals(rows, 2026, { split: true, match: { 'Downtown Campus': 'downtown', 'Northside Campus': 'northside', 'Riverside Campus': 'riverside', 'All Campuses': 'shared' } });
    hub.budgetSaveCards(loose.filter(x => x[3]).map(x => ({ date: '2026-11-' + ('0' + x[4]).slice(-2), desc: x[1].toUpperCase(), member: x[3], amount: x[2] })));
    hub.budgetSaveTransactions(tx, { split: true });
    // Every budget is split but three, so the page shows both
    hub.campusMoneySplit(L.filter(l => ['5200', '5300', '5400'].indexOf(l.code) < 0).map(l => ({ code: l.code, parts: (S[l.code] || []).filter(p => p[0] !== 'shared').reduce((o, p, i, P) => { const used = Object.values(o).reduce((t, v) => t + v, 0); o[p[0]] = i === P.length - 1 && !S[l.code].some(q => q[0] === 'shared') ? l.annual - used : Math.floor(l.annual * p[1] / 10) * 10; return o; }, {}) })).filter(x => Object.keys(x.parts).length), '', 2026);
  } catch (e) { log.push('money: ' + e.message); } });
  return log;
}
