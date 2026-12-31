// The sample visitor's look choices (photo, tabs, More order, light or dark, color), kept in their own browser.
const MINE = /^EZ(SKIN|LOOK)_/;
const read = (store, key) => { try { const o = JSON.parse(store.getItem(key) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
/** The look choices this page holds right now. */
export const lookNow = props => { const o = {}; Object.keys(props).forEach(k => { if (MINE.test(k)) o[k] = String(props[k]); }); return o; };
/** Puts the visitor's kept choices on a freshly made sample. */
export function lookRestore(props, store, key) { const o = read(store, key); Object.keys(o).forEach(k => { if (MINE.test(k)) props[k] = String(o[k]); }); }
/** Keeps only what this request changed, so an older tab never undoes a newer tab's choice (issue 871). */
export function lookKeep(props, before, store, key) {
  const now = lookNow(props), ch = [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(k => before[k] !== now[k]); if (!ch.length) return;
  const o = read(store, key); ch.forEach(k => { if (k in now) o[k] = now[k]; else delete o[k]; });
  try { store.setItem(key, JSON.stringify(o)); } catch (e) {}
}
