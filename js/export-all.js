// "Everything, for AI": the saved data of every app in this browser, in one
// file to give to Claude (or keep as a full backup). Sync settings, tokens,
// passphrases and push subscriptions are never included. Pure functions.

import { APPS } from './apps.js';

const SECRET = /^(token|passphrase|gistId|sub|keys|auth|p256dh|endpoint|password|apiKey)$/i;

/** A copy of a value with secret-looking fields removed, at any depth. */
export function scrub(value) {
  if (Array.isArray(value)) return value.map(scrub);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !SECRET.test(k)).map(([k, v]) => [k, scrub(v)]));
}

/** Each app's saved data: [{ id, name, about, data }] (data null when not used here). */
export function collect(storage = globalThis.localStorage) {
  const read = (key) => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };
  return [
    { id: 'home', name: 'Home', about: 'Daily check-ins (mood, tags, notes), to-dos, links', data: read('home:v1') },
    ...Object.entries(APPS).map(([id, a]) => ({ id, name: a.name, about: a.about, data: read(a.key) })),
  ].map((x) => ({ ...x, data: x.data ? scrub(x.data) : null }));
}

export function allForAI(apps, today) {
  const used = apps.filter((a) => a.data);
  return `# All my app data (exported ${today})

This is everything my personal apps store, as JSON per app. I work shifts in an IT control room in Berlin
(roster codes are in Shift Rhythm). Please look across the apps for patterns: how my shifts affect sleep,
mood (Home check-ins: 1 = awful … 5 = great), workouts, reading and studying, and suggest small changes.

Apps included: ${used.map((a) => a.name).join(', ') || 'none used in this browser'}.
${apps.filter((a) => !a.data).length ? `Not used in this browser: ${apps.filter((a) => !a.data).map((a) => a.name).join(', ')}.` : ''}

${used.map((a) => `## ${a.name}\n\n${a.about}.\n\n\`\`\`json\n${JSON.stringify(a.data)}\n\`\`\``).join('\n\n')}
`;
}
