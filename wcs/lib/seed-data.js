// Fills the Wayne Christian School demo HUB with believable activity, through the HUB's own functions, with dates around
// today. Every person is made up. Runs in the browser each time the demo loads, and in Node for tests.
import { runHub } from '../runtime/engine.js';
import { WCS_LOGO } from './wcs-logo.js';
const D = '@wcs.demo', E = k => k + D;
const ymd = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const wd = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); while (x.getDay() === 0 || x.getDay() === 6) x.setDate(x.getDate() + 1); return ymd(x, 0); };
const fri = (d, wk) => { const x = new Date(d); x.setDate(x.getDate() + ((5 - x.getDay() + 7) % 7) + 7 * (wk || 0)); return ymd(x, 0); };

export function seedSample(church, now) {
  now = now || new Date();
  const log = [];
  const as = (who, job) => { const r = runHub(church, E(who), (hub, ctx) => { if (hub.EZ_AS_) hub.EZ_AS_.email = E(who); return job(hub, ctx); }); if (!r.ok) log.push(who + ': ' + r.error); return r.value; };
  delete church.props.SHEET_ID;
  as('rachel.carter', hub => hub.ezSetupChurch());
  // The school logo in the HUB header (a real HUB reads it from Drive and keeps it 6 hours, the same way)
  church.cache.set('hublogo_wcs-logo', { v: JSON.stringify(WCS_LOGO), t: Date.now() + 365 * 864e5 });

  // Time off: approved and waiting requests
  // [who, reason, from, to, sub: [preferred, plans] or null when no sub is needed]
  const reqs = [['emily.brooks', 'Personal', 3, 3, ['Mrs. Lowe', 'Sub plans are in the red folder on my desk. Reading groups at 9, math at 10:15, lunch duty at 11:30 (swapped with Mr. Lee).']],
    ['david.chen', 'Professional Development', 8, 9, ['', 'Labs are set up in room 214. Period 3 has a quiz (answer key in the top drawer).']], ['amy.walker', 'Sick', 0, 0, ['', 'Morning work is on the board. Specials at 1:00.']],
    ['tony.garcia', 'Field Trip or School Event', 6, 6, null], ['sarah.kim', 'Personal', 11, 11, ['Mr. Hall', 'Lesson plans are in Google Classroom under “Sub Day.”']],
    ['grace.lin', 'Professional Development', 15, 16, null], ['paul.james', 'Personal', 20, 20, null], ['beth.nolan', 'Sick', 2, 2, ['', 'Choir: run the Christmas program songs. Art: free draw.']]];
  reqs.forEach(([who, why, a, b, sub]) => as(who, hub => { try { hub.leaveRequest({ type: 'pto', start: wd(now, a), end: wd(now, b) < wd(now, a) ? wd(now, a) : wd(now, b), note: why,
    sub: sub ? { need: true, preferred: sub[0], plans: sub[1] } : { need: false } }); } catch (e) { log.push('leave ' + who + ': ' + e.message); } }));
  const approve = who => as(who, hub => { hub.leaveRequests_().filter(r => r.status === 'Pending' && r.email !== E(who)).forEach(r => { try { hub.leaveDecide(r.id, true, ''); } catch (e) {} }); });
  approve('laura.hill'); approve('mark.owens'); approve('rachel.carter');
  // Each person's reason for their time off (what outWhySet saves when the HUB asks them), so the calendar shows it like a real HUB
  // The front office has confirmed two subs already; the rest still need one (they show on the office's My Board)
  as('susan.wright', hub => { try { const d = hub.subsData(); [['Emily', 'Carol Lowe'], ['Amy', 'Dan Pierce · 919-555-0142']].forEach(([n, sub]) => { const r = d.rows.find(x => x.name.indexOf(n) === 0 && x.need); if (r) hub.subsAssign(r.id, sub); }); } catch (e) { log.push('subs: ' + e.message); } });
  const first = k => k.split('.')[0].replace(/^./, c => c.toUpperCase());
  reqs.forEach(([who, why]) => (church.calendar || []).forEach(e => { if (e.title === first(who) + ' - Vacation/Sick') e.title = first(who) + ' - ' + why; }));
  // School closed days: Christmas Break in December, a teacher workday otherwise
  as('rachel.carter', hub => { const y = now.getFullYear(), m = now.getMonth(); try { if (m === 11) hub.settingsClosedAdd(y + '-12-19', y + '-12-31', 'Christmas Break'); else hub.settingsClosedAdd(ymd(now, 18), ymd(now, 18), 'Teacher Workday'); } catch (e) { log.push('closed: ' + e.message); } });

  // Projects: the school's boards (renamed and added the way a HUB admin would), then projects and items
  as('rachel.carter', hub => {
    const b0 = hub.projData().boards, id = n => (b0.find(x => new RegExp(n, 'i').test(x.name)) || {}).id;
    const ren = (old, name, leads) => { const i = id(old); if (i) try { hub.projSaveBoard(i, name, leads.map(E).join(', '), false); } catch (e) { log.push('board ' + name + ': ' + e.message); } };
    ren('Administration', 'Administration & Facilities', ['rachel.carter', 'nick.foster']);
    ren('Communications', 'Admissions & Communications', ['susan.wright']);
    ren('Family', 'Preschool & Elementary', ['hannah.reed', 'laura.hill']);
    ren('Young Adults', 'Middle & High School', ['mark.owens']);
    [['Athletics', ['tony.garcia']], ['Fine Arts', ['beth.nolan']], ['SOAR Support Center', ['grace.lin']]].forEach(([n, l]) => { try { hub.projSaveBoard('', n, l.map(E).join(', '), false); } catch (e) { log.push('board ' + n + ': ' + e.message); } });
    const d = hub.projData(), b = n => (d.boards.find(x => new RegExp(n, 'i').test(x.name)) || {}).id;
    const mk = (board, title, items) => { if (!board) return; hub.projAddProject(board, title, '', ''); const p = hub.projData().projects.filter(x => x.title === title).pop(); if (!p) return;
      items.forEach(([t, who, due]) => { try { hub.projAddStep(p.id, t, E(who), due); } catch (e) {} }); };
    mk(b('All Staff'), 'Christmas Program', [['Final rehearsal schedule', 'beth.nolan', ymd(now, 2)], ['Program booklets to the printer', 'susan.wright', ymd(now, 4)], ['Risers and sound check', 'nick.foster', ymd(now, 5)], ['Class performance lineup', 'laura.hill', ymd(now, 3)], ['Parent volunteer sign-up', 'emily.brooks', ymd(now, 6)]]);
    mk(b('Administration'), 'ACSI Accreditation Visit', [['Update the self-study report', 'james.porter', ymd(now, 21)], ['Gather lesson plan samples', 'laura.hill', ymd(now, 14)], ['Safety drill log', 'nick.foster', ymd(now, 10)]]);
    mk(b('Administration'), 'Gym Bleacher Repair', [['Get three quotes', 'nick.foster', ymd(now, -3)], ['Budget approval', 'kim.taylor', ymd(now, 5)]]);
    mk(b('Admissions'), 'Spring Open House', [['Save-the-date postcards', 'susan.wright', ymd(now, 12)], ['Campus tour volunteers', 'paul.james', ymd(now, 20)], ['Social posts', 'susan.wright', ymd(now, 25)]]);
    mk(b('Preschool'), 'Kindergarten Readiness Night', [['Book the cafeteria', 'hannah.reed', ymd(now, 7)], ['Parent packet', 'amy.walker', ymd(now, 9)]]);
    mk(b('Middle'), 'Science Fair', [['Judging rubric', 'david.chen', ymd(now, 8)], ['Project sign-ups', 'sarah.kim', ymd(now, -2)], ['Order trifold boards', 'mark.owens', ymd(now, 4)]]);
    mk(b('Athletics'), 'Basketball Season', [['Officials schedule', 'tony.garcia', ymd(now, 3)], ['Concession volunteers', 'tony.garcia', fri(now)], ['Bus requests for away games', 'nick.foster', ymd(now, 6)]]);
    mk(b('Fine Arts'), 'Spring Musical', [['Audition notices', 'beth.nolan', ymd(now, 14)], ['Set build crew', 'nick.foster', ymd(now, 40)]]);
    mk(b('SOAR'), 'Spring Testing Accommodations', [['Accommodation list for teachers', 'grace.lin', ymd(now, 18)], ['Book quiet testing rooms', 'grace.lin', ymd(now, 22)]]);
  });

  // Chat: the channels a school staff would use. The first channels come from the HUB's church boards (family-ministry...):
  // close those and add the school's own, with the people who'd be in each.
  as('rachel.carter', hub => { try {
    const sh = hub.chatSheet_('Chat Channels', ['ID', 'Name', 'Kind', 'Members', 'Created', 'By', 'Topic', 'Archived']);
    hub.chatChannels_().filter(c => c.kind === 'public').forEach(c => sh.getRange(c.row, 8).setValue('yes')); hub.chatBump_();
    [['front-office', 'Visitors, early pickups, phone messages', ['susan.wright', 'kim.taylor', 'nick.foster', 'jenna.cole']],
     ['elementary', 'Preschool through 5th grade teachers', ['laura.hill', 'hannah.reed', 'emily.brooks', 'amy.walker', 'jenna.cole', 'ruth.adams']],
     ['middle-and-high-school', '6th through 12th grade teachers', ['mark.owens', 'david.chen', 'sarah.kim', 'paul.james', 'ruth.adams']],
     ['car-line-and-duty', 'Car line, lunch and recess duty', ['susan.wright', 'nick.foster', 'emily.brooks', 'amy.walker', 'david.chen', 'sarah.kim']],
     ['sub-coverage', 'Who’s out and who’s covering', ['susan.wright', 'laura.hill', 'mark.owens', 'james.porter']],
     ['athletics', 'Games, buses and practice schedules', ['tony.garcia', 'nick.foster', 'mark.owens', 'david.chen']],
     ['fine-arts', 'Choir, band, drama and art', ['beth.nolan', 'ruth.adams', 'emily.brooks']],
     ['soar-support', 'Learning support and accommodations', ['grace.lin', 'laura.hill', 'mark.owens', 'emily.brooks', 'sarah.kim']],
     ['facilities', 'Repairs, room setups and maintenance', ['nick.foster', 'susan.wright', 'kim.taylor']],
     ['tech-help', 'Chromebooks, projectors and logins', ['ruth.adams', 'james.porter']],
     ['prayer-requests', 'Needs and praises from our staff', ['laura.hill', 'beth.nolan', 'grace.lin', 'emily.brooks', 'susan.wright']]]
      .forEach(([n, topic, who]) => { try { hub.chatNewChannel(n, false, who.map(E), topic); } catch (e) { log.push('channel ' + n + ': ' + e.message); } });
    const h = hub.chatHome(), ch = n => (h.channels.find(c => c.name === n) || {}).id;
    [['elementary', 'laura.hill', 'Reminder: report card comments are due in Gradebook by Friday at 3.'], ['car-line-and-duty', 'susan.wright', 'Need one more person for lunch duty Thursday. Any takers?'],
     ['tech-help', 'ruth.adams', 'The projector in room 112 is fixed. Let me know if any others act up.']].forEach(([n, who, t]) => { const id = ch(n); if (id) as(who, x => x.chatSend(id, t)); });
  } catch (e) { log.push('channels: ' + e.message); } });
  // Chat: messages in #all-staff and a DM
  as('rachel.carter', hub => { try { const h = hub.chatHome(); const ch = n => (h.channels.find(c => new RegExp(n, 'i').test(c.name)) || {}).id;
    const all = ch('all-staff|all staff'); if (all) {
      as('susan.wright', x => x.chatSend(all, 'Good morning! Christmas Program booklets go to the printer Thursday. Send me any last changes.'));
      as('nick.foster', x => x.chatSend(all, 'Heads up: car line moves to the back lot Friday while the front lot gets resealed.'));
      as('beth.nolan', x => x.chatSend(all, 'Thank you, teachers, for sending classes to rehearsal on time this week. It shows!'));
      as('rachel.carter', x => x.chatSend(all, 'Faculty devotions are in the library at 7:30 tomorrow. Coffee is on me.')); } } catch (e) { log.push('chat: ' + e.message); } });
  as('rachel.carter', hub => { try { const h = hub.chatHome(); (h.browse || []).forEach(c => { try { hub.chatJoin(c.id); } catch (e) {} });
    const dm = hub.chatDM([E('kim.taylor')]); const id = dm && (dm.id || (dm.channel && dm.channel.id)); if (id) as('kim.taylor', x => x.chatSend(id, 'Can you look at the athletics travel budget when you get a minute?')); } catch (e) { log.push('chat2: ' + e.message); } });

  // Org chart
  as('rachel.carter', hub => { try { hub.orgSave([
    { id: 'hos', role: 'Head of School', name: 'Rachel Carter', to: '' }, { id: 'cao', role: 'Chief Academic Officer', name: 'James Porter', to: 'hos', exec: true },
    { id: 'bus', role: 'Business Manager', name: 'Kim Taylor', to: 'hos' }, { id: 'pre', role: 'Preschool Director', name: 'Hannah Reed', to: 'hos' },
    { id: 'elp', role: 'Elementary Principal', name: 'Laura Hill', to: 'cao' }, { id: 'msp', role: 'Middle & High School Principal', name: 'Mark Owens', to: 'cao' },
    { id: 'soar', role: 'SOAR Support Center', name: 'Grace Lin', to: 'cao' }, { id: 'ath', role: 'Athletic Director', name: 'Tony Garcia', to: 'msp' },
    { id: 'fa', role: 'Fine Arts Director', name: 'Beth Nolan', to: 'msp' }, { id: 'gc', role: 'College & Career Counselor', name: 'Paul James', to: 'msp' },
    { id: 'off', role: 'Front Office Manager', name: 'Susan Wright', to: 'bus' }, { id: 'fac', role: 'Facilities Manager', name: 'Nick Foster', to: 'bus' }]); } catch (e) { log.push('org: ' + e.message); } });

  // Certifications: a mix of expired, due soon and current, so the admin view and the reminders show
  as('rachel.carter', hub => { const C = (who, type, days, detail) => { try { hub.certSave({ email: E(who), type: type, expires: ymd(now, days), detail: detail || '' }); } catch (e) { log.push('cert ' + who + ': ' + e.message); } };
    C('tony.garcia', 'cpr', -8, 'Athletics'); C('emily.brooks', 'cpr', 21); C('hannah.reed', 'training', 38, '14 of 20 hours · Preschool'); C('david.chen', 'license', 45, 'NC Class A');
    C('sarah.kim', 'background', 57); C('amy.walker', 'cpr', 210); C('laura.hill', 'license', 640, 'NC Class A'); C('mark.owens', 'license', 400); C('jenna.cole', 'background', 300);
    C('beth.nolan', 'cpr', 150); C('grace.lin', 'license', 820); C('paul.james', 'background', 500); C('emily.brooks', 'license', 900, 'NC Class A'); C('rachel.carter', 'cpr', 320);
    C('jenna.cole', 'training', 160, '18 of 20 hours · Extended Care'); C('nick.foster', 'background', 420); });

  // Duty schedule: who has each duty every week, plus one swap waiting for approval and one already approved
  as('rachel.carter', hub => { try {
    const G = { carAM: ['emily.brooks', 'amy.walker', 'nick.foster', 'emily.brooks', 'sarah.kim'], lunch: ['david.chen', 'sarah.kim', 'amy.walker', 'emily.brooks', 'paul.james'],
      recess: ['amy.walker', 'emily.brooks', 'ruth.adams', 'jenna.cole', 'amy.walker'], carPM: ['paul.james', 'david.chen', 'emily.brooks', 'sarah.kim', 'nick.foster'], after: ['jenna.cole', 'jenna.cole', 'jenna.cole', 'jenna.cole', 'ruth.adams'] };
    Object.keys(G).forEach(k => G[k].forEach((who, i) => hub.dutySet(k, i + 1, E(who)))); } catch (e) { log.push('duty: ' + e.message); } });
  const nextDay = dn => { const x = new Date(now); x.setDate(x.getDate() + 1); while (x.getDay() !== dn) x.setDate(x.getDate() + 1); return ymd(x, 0); };
  as('david.chen', hub => { try { hub.dutySwapAsk(nextDay(1), 'lunch', E('paul.james'), 'Science fair judging that day'); } catch (e) { log.push('swap: ' + e.message); } });
  as('sarah.kim', hub => { try { hub.dutySwapAsk(nextDay(5), 'carAM', E('nick.foster'), ''); } catch (e) { log.push('swap2: ' + e.message); } });
  as('rachel.carter', hub => { try { const p = hub.dutyData(nextDay(5)).pending.find(x => /Sarah/.test(x.from)); if (p) hub.dutySwapDecide(p.id, true); } catch (e) { log.push('swap3: ' + e.message); } });

  // Staff prayer
  as('laura.hill', hub => { try { hub.prayerPost('Pray for our elementary students and families as Christmas break gets close.'); } catch (e) { log.push('prayer: ' + e.message); } });
  as('tony.garcia', hub => { try { hub.prayerPost('Safe travel for our basketball teams on the road this week.'); } catch (e) {} });
  as('grace.lin', hub => { try { hub.prayerPost('Wisdom for our SOAR teachers as we plan spring testing.'); } catch (e) {} });

  // Missing receipts on school cards
  as('rachel.carter', hub => { try { const sh = hub.ss_().getSheetByName('Missing Receipts'); [[-2, 'Lakeshore Learning', 84.15, 'hannah.reed'], [-5, 'Dick’s Sporting Goods', 212.4, 'tony.garcia'], [-8, 'Lowe’s', 63.88, 'nick.foster'], [-4, 'Amazon', 46.2, 'rachel.carter'], [-9, 'Chick-fil-A', 118.6, 'tony.garcia']]
    .forEach(([d, m, a, who], i) => sh.appendRow(['S' + i, ymd(now, d), m, a, '', '', E(who), new Date(), 'Missing'])); } catch (e) { log.push('receipts: ' + e.message); } });

  return log;
}
