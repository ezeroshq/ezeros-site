// How the built HUB pages print values, matching Google's templates: HTML-escaped in markup, JavaScript inside <script>,
// and string content (no quotes added) inside a quoted string in a script.
export const __esc = v => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const __str = v => String(v === undefined || v === null ? '' : v);
export const __js = v => JSON.stringify(v === undefined ? null : v).replace(/</g, '\\u003c');
export const __jss = v => JSON.stringify(String(v === undefined || v === null ? '' : v)).slice(1, -1).replace(/'/g, '\\x27').replace(/\//g, '\\/').replace(/</g, '\\u003c');
