import { seedNew } from './seed-new.js';
// Fills the sample church with believable activity, through the HUB's own functions, with dates around today.
// Runs in the browser each time the sample loads (so dates are always current) and in Node for tests.
import { runHub, settingsProps } from '../runtime/engine.js';
const D = '@cedarhill.church', E = k => k + D;
const ymd = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const fri = (d, wk) => { const x = new Date(d); x.setDate(x.getDate() + ((5 - x.getDay() + 7) % 7) + 7 * (wk || 0)); return ymd(x, 0); };

// A weekday n days out (n weekdays long when b is given), so a made-up day off never lands on a weekend.
const wk = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); while (x.getDay() === 0 || x.getDay() === 6) x.setDate(x.getDate() + 1); return ymd(x, 0); };
const sun = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); while (x.getDay()) x.setDate(x.getDate() + 1); return ymd(x, 0); };
/** What the church is getting ready for, so the sample never shows Christmas in March. */
export function season(now) {
  const m = now.getMonth();
  return m >= 9 ? { t: 'Christmas Eve', order: 'Order lilies' } : m < 4 ? { t: 'Easter', order: 'Order lilies for the stage' } : { t: 'Fall Kickoff', order: 'Order name tags and signs' };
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

  seedNew(as, log, now, E);
  return log;
}
