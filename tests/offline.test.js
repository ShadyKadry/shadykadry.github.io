// The offline worker (sw.js), run against a fake cache and network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const code = readFileSync(new URL('sw.js', root), 'utf8');
const SITE = 'https://site.test/';
const version = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version;

/** Loads sw.js. `net` maps a URL to a body; anything else fails like a lost connection. */
function worker(scope, net, stores = new Map()) {
  const on = {};
  const asked = [];
  const abs = (r) => new URL(typeof r === 'string' ? r : r.url, scope).href;
  const bare = (u) => u.split('?')[0];
  class FakeRequest { constructor(url, init = {}) { this.url = abs(url); this.method = 'GET'; this.mode = 'cors'; Object.assign(this, init); } }
  const fetch = async (r) => {
    asked.push(abs(r));
    if (!(bare(abs(r)) in net)) throw new TypeError('offline');
    return new Response(net[bare(abs(r))]);
  };
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (r) => m.get(bare(abs(r)))?.clone(),
      put: async (r, res) => { m.set(bare(abs(r)), res); },
      add: async (r) => { m.set(bare(abs(r)), await fetch(r)); },
      addAll: async (rs) => { for (const r of rs) m.set(bare(abs(r)), await fetch(r)); },
    };
  };
  const self = { addEventListener: (type, fn) => { on[type] = fn; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, location: new URL(scope) };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (k) => stores.delete(k) };
  vm.runInNewContext(code, { self, caches, fetch, URL, Request: FakeRequest, Response, Set, Promise, location: self.location, console });
  const fire = async (type, extra = {}) => {
    const waits = [];
    let answer;
    on[type]({ waitUntil: (p) => waits.push(p), respondWith: (p) => { answer = p; }, ...extra });
    const res = await answer;
    await Promise.all(waits);
    return res;
  };
  return { stores, asked, install: () => fire('install'), activate: () => fire('activate'), get: (url, mode = 'cors') => fire('fetch', { request: new FakeRequest(url, { mode }) }) };
}

const isHome = /const OWN = \[/.test(code);
const scope = isHome ? SITE : `${SITE}app/`;
const listed = [...code.match(/const (?:FILES|OWN) = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const everything = Object.fromEntries(listed.map((f) => [new URL(f, scope).href, `new ${f}`]));

test('every file of the app is kept for offline use, and the version matches', () => {
  const js = readdirSync(new URL('js/', root), { recursive: true }).map((f) => `js/${String(f).replaceAll('\\', '/')}`).filter((f) => f.endsWith('.js'));
  const names = listed.map((f) => f.replace(/^\.?\//, ''));
  assert.deepEqual(js.filter((f) => !names.includes(f)), []);
  assert.deepEqual(names.filter((f) => f && !existsSync(new URL(f, root))), []);
  assert.match(code, new RegExp(`VERSION = 'v${version.replaceAll('.', '\\.')}'`));
});

test('opens from this device without waiting for the network', async () => {
  const w = worker(scope, everything);
  await w.install();
  w.asked.length = 0;
  assert.equal(await (await w.get(`${scope}?x=1`, 'navigate')).text(), `new ${listed[0]}`);
  assert.match(await (await w.get(new URL('js/app.js', scope).href)).text(), /app\.js$/);
  assert.deepEqual(w.asked, []);
});

test('never answers with another app’s copy, and only clears its own old versions', async () => {
  const file = new URL('js/app.js', scope).href;
  const stores = new Map([['another-app-v1', new Map([[file, new Response('old copy')]])]]);
  const prefix = code.match(/const CACHE = `([a-z-]+)-\$/)[1];
  stores.set(`${prefix}-v0.0.1`, new Map());
  const w = worker(scope, everything, stores);
  await w.install();
  await w.activate();
  assert.match(await (await w.get(file)).text(), /^new /);
  assert.deepEqual([...stores.keys()].sort(), ['another-app-v1', `${prefix}-v${version}`].sort());
});

test('a script that is missing offline is an error, not the start page', async () => {
  const w = worker(scope, everything);
  await w.install();
  const res = await w.get(new URL('js/nope.js', scope).href);
  if (res) assert.equal(res.type, 'error');
});

if (isHome) {
  test('the other apps’ modules: kept at install, answered at once, refreshed behind it', async () => {
    const { FOREIGN_MODULES } = await import('../js/apps.js');
    const foreign = [...code.match(/const FOREIGN = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(FOREIGN_MODULES.filter((f) => !foreign.includes(f)), []);
    const url = new URL(FOREIGN_MODULES[0], SITE).href;
    const net = { ...everything, [url]: 'one' };
    const w = worker(scope, net);
    await w.install(); // the other foreign files fail here, and that is fine
    net[url] = 'two';
    assert.equal(await (await w.get(url)).text(), 'one');
    assert.equal(await (await w.get(url)).text(), 'two');
    delete net[url];
    assert.equal(await (await w.get(url)).text(), 'two');
    assert.equal(await w.get(`${SITE}workout-log/index.html`, 'navigate'), undefined, 'other pages are left alone');
  });
}
