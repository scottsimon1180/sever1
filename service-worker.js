/* iOS 6 Simulator -- the service worker (registered by js/pwa.js).
 *
 * A launch waits for nothing on the network. Every file the app has used is
 * kept in Cache Storage and served from there, so the page, its stylesheets,
 * its modules and its artwork all arrive at once, from the phone.
 *
 * The files are kept as one version: a set of caches, `ios6-sim-<stamp>`,
 * of which one is live. After each launch the page asks for a check
 * (`update`): every file in the live set is asked for again, conditionally,
 * and if any has changed on the server a complete new set is built beside
 * the live one. The next launch -- the next navigation -- makes it live,
 * before the page is served. So a page never mixes two versions, and an
 * upload shows on the launch after the one that noticed it. There is no
 * version number to bump.
 *
 * Which set is live, and which is waiting, is written in `ios6-sim-meta`,
 * because a service worker keeps no memory between its runs.
 */

const PREFIX = 'ios6-sim-';
const META = `${PREFIX}meta`;
const SCOPE = self.registration.scope;
/* The page is kept under the folder's own URL, which every host serves;
   some redirect index.html to it, and a navigation cannot be answered with
   a redirected response. */
const PAGE = SCOPE;
/* Checks closer together than this are the same check. */
const CHECK_GAP = 60 * 1000;
/* Requests in flight at once during a check. */
const PARALLEL = 6;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await tidy();
    await self.clients.claim();
  })());
});

/* Which set is which ----------------------------------------------------- */

const pointer = (key) => new URL(`__${key}`, SCOPE).href;

async function readPointer(key) {
  const meta = await caches.open(META);
  const response = await meta.match(pointer(key));
  return response ? response.text() : null;
}

async function writePointer(key, name) {
  const meta = await caches.open(META);
  if (name) await meta.put(pointer(key), new Response(name));
  else await meta.delete(pointer(key));
}

let liveSet = null;

function live() {
  liveSet ||= (async () => {
    const name = await readPointer('live');
    if (name) return name;
    const fresh = `${PREFIX}${Date.now()}`;
    await writePointer('live', fresh);
    return fresh;
  })();
  return liveSet.then((name) => caches.open(name));
}

/* A set a check finished becomes live here, as a launch begins. */
async function promote() {
  const next = await readPointer('next');
  if (!next) return;
  const old = await readPointer('live');
  await writePointer('live', next);
  await writePointer('next', null);
  liveSet = Promise.resolve(next);
  if (old && old !== next) await caches.delete(old);
}

/* Sets left behind by a check that never finished. */
async function tidy() {
  const keep = new Set([META, await readPointer('live'), await readPointer('next')]);
  const names = await caches.keys();
  await Promise.all(names
    .filter((name) => name.startsWith(PREFIX) && !keep.has(name))
    .map((name) => caches.delete(name)));
}

/* Serving ---------------------------------------------------------------- */

const keepable = (response) =>
  response.status === 200 && response.type === 'basic' && !response.redirected;

function isPage(url) {
  const scope = new URL(SCOPE);
  return url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;

  if (request.mode === 'navigate') {
    /* Only the app itself: tests/ and anything else beside it load as
       they always did. */
    if (isPage(url)) event.respondWith(page(request));
    return;
  }
  event.respondWith(asset(request));
});

async function page(request) {
  try {
    await promote();
  } catch {
    /* The set already live serves this launch. */
  }
  return fromCache(PAGE, request);
}

const asset = (request) => fromCache(request, request);

/* The live set's copy of `key`; else the network's, kept for next time. */
async function fromCache(key, request) {
  let cache = null;
  try {
    cache = await live();
    const hit = await cache.match(key, { ignoreVary: true });
    if (hit) return hit;
  } catch {
    /* Cache Storage can be unavailable; the network still answers. */
  }
  const response = await fetch(request);
  if (cache && keepable(response)) cache.put(key, response.clone()).catch(() => {});
  return response;
}

/* Checking for a new version --------------------------------------------- */

let checking = null;
let lastCheck = 0;

/* 'update' is the check behind a launch, and is skipped if one ran lately.
   'refresh' is the Refresh button (js/pwa.js): it checks whatever the time,
   and answers on the port it came with once the check is over, so the page
   can load again and get what was found. */
self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type !== 'update' && type !== 'refresh') return;
  const forced = type === 'refresh';
  if (!checking && (forced || Date.now() - lastCheck >= CHECK_GAP)) {
    const urls = Array.isArray(event.data.urls) ? event.data.urls : [];
    checking = check(urls).catch(() => {}).finally(() => {
      checking = null;
    });
  }
  const port = forced ? event.ports[0] : null;
  const done = Promise.resolve(checking).then(() => {
    if (port) port.postMessage({ type: 'refreshed' });
  });
  event.waitUntil(done);
});

async function same(a, b) {
  const [x, y] = await Promise.all([a.clone().arrayBuffer(), b.clone().arrayBuffer()]);
  if (x.byteLength !== y.byteLength) return false;
  const p = new Uint8Array(x);
  const q = new Uint8Array(y);
  for (let i = 0; i < p.length; i += 1) if (p[i] !== q[i]) return false;
  return true;
}

/* Every file the live set holds, and every file the page just used, asked
   for again. A 304 keeps the copy; a new body goes in the new set; a 404
   leaves the file out. Anything else -- offline, a server error -- abandons
   the check, and the live set carries on. */
async function check(posted) {
  const current = await live();
  const urls = new Set([PAGE]);
  for (const request of await current.keys()) urls.add(request.url);
  for (const value of posted) {
    try {
      const url = new URL(value, SCOPE);
      url.hash = '';
      if (url.href.startsWith(SCOPE) && !url.pathname.endsWith('/service-worker.js')) urls.add(url.href);
    } catch {
      /* Not a URL. */
    }
  }

  const name = `${PREFIX}${Date.now()}`;
  const next = await caches.open(name);
  let differs = false;

  const one = async (url) => {
    const cached = await current.match(url, { ignoreVary: true });
    const headers = {};
    const etag = cached?.headers.get('ETag');
    const modified = cached?.headers.get('Last-Modified');
    if (etag) headers['If-None-Match'] = etag;
    if (modified) headers['If-Modified-Since'] = modified;
    const response = await fetch(url, { cache: 'no-store', headers, credentials: 'same-origin' });

    if (response.status === 304 && cached) {
      await next.put(url, cached);
    } else if (keepable(response)) {
      /* A server that ignores the question sends the whole file again. */
      const unchanged = cached && await same(cached, response);
      if (!unchanged) differs = true;
      await next.put(url, unchanged ? cached : response);
    } else if (response.status === 404 || response.status === 410) {
      differs = true;
    } else {
      throw new Error(`${url}: ${response.status}`);
    }
  };

  try {
    const queue = [...urls];
    const worker = async () => {
      while (queue.length) await one(queue.shift());
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
  } catch (error) {
    await caches.delete(name);
    throw error;
  }

  lastCheck = Date.now();
  if (!differs) {
    await caches.delete(name);
    return;
  }
  const waiting = await readPointer('next');
  await writePointer('next', name);
  if (waiting && waiting !== name) await caches.delete(waiting);
}
