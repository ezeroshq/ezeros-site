// Stand-ins the sample HUB needs beyond the server engine: a calendar kept in memory (staff out, birthdays, prayer,
// office closed), Drive that has no files, and mail that goes nowhere. Same calls the HUB makes on Google.
export function sampleOverrides(ctx, church) {
  const cal = church.calendar || (church.calendar = []);   // [{id, cal, title, start, end, allDay, desc, loc, tags}]
  const newId = () => 'ev' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + '@sample';   // never one a deleted event had: the HUB may still remember it
  const ev = e => ({
    getId: () => e.id, getTitle: () => e.title, setTitle: t => { e.title = t; }, getDescription: () => e.desc || '', setDescription: d => { e.desc = d; },
    getLocation: () => e.loc || '', setLocation: l => { e.loc = l; }, isAllDayEvent: () => !!e.allDay,
    getStartTime: () => new Date(e.start), getEndTime: () => new Date(e.end), getAllDayStartDate: () => new Date(e.start), getAllDayEndDate: () => new Date(e.end),
    setAllDayDates: (a, b) => { e.start = +a; e.end = +(b || a) + (b ? 0 : 86400000); }, setTime: (a, b) => { e.start = +a; e.end = +b; },
    getTag: k => (e.tags || {})[k] || null, setTag: (k, v) => { (e.tags = e.tags || {})[k] = String(v); }, getColor: () => e.color || '', setColor: c => { e.color = c; },
    getGuestList: () => [], getCreators: () => [], getMyStatus: () => 'OWNER', deleteEvent: () => { const i = cal.indexOf(e); if (i >= 0) cal.splice(i, 1); },
    addEmailReminder: () => {}, addPopupReminder: () => {}, removeAllReminders: () => {}, setVisibility: () => {}, getEventSeries: () => ({ deleteEventSeries: () => { const i = cal.indexOf(e); if (i >= 0) cal.splice(i, 1); } })
  });
  const day = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const calendar = id => ({
    getId: () => id, getName: () => 'Staff Out', getColor: () => '#016e8f', setColor: () => {}, setTimeZone: () => {},
    getEvents: (a, b) => cal.filter(e => e.cal === id && e.start < +b && e.end > +a).sort((x, y) => x.start - y.start).map(ev),
    getEventsForDay: d => { const a = day(d), b = +a + 86400000; return cal.filter(e => e.cal === id && e.start < b && e.end > +a).map(ev); },
    getEventById: i => { const e = cal.find(x => x.id === i); return e ? ev(e) : null; },
    createAllDayEvent: (t, a, b, o) => { if (b && !(b instanceof Date)) { o = b; b = null; } const e = { id: newId(), cal: id, title: t, start: +day(a), end: +(b ? day(b) : +day(a) + 86400000), allDay: true, desc: (o || {}).description || '' }; cal.push(e); return ev(e); },
    createEvent: (t, a, b, o) => { const e = { id: newId(), cal: id, title: t, start: +a, end: +b, desc: (o || {}).description || '', loc: (o || {}).location || '' }; cal.push(e); return ev(e); },
    createAllDayEventSeries: (t, a, r, o) => { const e = { id: newId(), cal: id, title: t, start: +day(a), end: +day(a) + 86400000, allDay: true, desc: (o || {}).description || '' }; cal.push(e); return ev(e); }
  });
  const rule = new Proxy({}, { get: (t, k) => () => rule });
  const nope = () => { throw new Error('Files are turned off in the sample HUB.'); };
  const folder = { getId: () => 'sample-folder', getName: () => 'Sample', getUrl: () => '#', createFile: nope, createFolder: () => folder, getFiles: () => ({ hasNext: () => false }), getFolders: () => ({ hasNext: () => false }),
    getFilesByName: () => ({ hasNext: () => false }), getFoldersByName: () => ({ hasNext: () => false }), setSharing: () => folder, addViewer: () => folder, addEditor: () => folder };
  const dir = new Proxy({}, { get: (t, k) => k === 'getDirections' ? () => ({ routes: [{ legs: [{ distance: { value: 19312, text: '12 mi' }, duration: { value: 1320, text: '22 mins' } }] }] }) : () => dir });
  return {
    Maps: { newDirectionFinder: () => dir, newGeocoder: () => ({ geocode: () => ({ results: [] }) }), DirectionFinder: { Mode: { DRIVING: 'driving' } } },
    CalendarApp: { getCalendarById: id => calendar(String(id)), getDefaultCalendar: () => calendar('default'), createCalendar: () => calendar('new'), newRecurrence: () => rule, getAllOwnedCalendars: () => [], Color: {}, EventColor: {} },
    DriveApp: { getFileById: () => { throw new Error('No file in the sample HUB.'); }, getFolderById: () => folder, getRootFolder: () => folder, createFolder: () => folder, createFile: nope,
      getFoldersByName: () => ({ hasNext: () => false }), getFilesByName: () => ({ hasNext: () => false }), searchFiles: () => ({ hasNext: () => false }), Permission: { VIEW: 'VIEW', EDIT: 'EDIT', NONE: 'NONE' }, Access: { ANYONE: 'ANYONE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', DOMAIN: 'DOMAIN', DOMAIN_WITH_LINK: 'DOMAIN_WITH_LINK', PRIVATE: 'PRIVATE' } }
  };
}
