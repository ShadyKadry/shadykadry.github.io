// Your own links: launcher tiles for any website or tool (e.g. a reader app,
// a work portal). Stored in Home's data, never in the code, so personal
// addresses stay private. A link: { id, name, url, hint }.

/** Validates and builds a link. Throws a message meant for the user. */
export function makeLink({ name, url, hint = '' }, id) {
  const n = String(name || '').trim().slice(0, 40);
  if (!n) throw new Error('A link needs a name.');
  let u;
  try {
    u = new URL(String(url || '').trim());
  } catch {
    throw new Error('That address isn’t a valid web address (it should start with https://).');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only web addresses (https://…) can be added.');
  return { id, name: n, url: u.href, hint: String(hint || '').trim().slice(0, 40) };
}

/**
 * Reads an "add this link" address: #/add-link?name=…&url=…&hint=…
 * (everything after # stays in the browser). Returns the fields or null.
 */
export function parseAddLink(hash) {
  const m = String(hash || '').match(/^#\/add-link\?(.*)$/);
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  if (!q.get('name') || !q.get('url')) return null;
  return { name: q.get('name'), url: q.get('url'), hint: q.get('hint') || '' };
}

/** The first letter (or two) of a name, for the tile's icon. */
export const initials = (name) => String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
