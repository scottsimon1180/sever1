/* The service worker (service-worker.js): the app launches from the phone's
 * own copy of its files, and checks the server for a new version behind it.
 *
 * Registered only once the page has loaded, so it never delays a launch.
 * Then, and whenever the app comes back into view, the page hands the
 * worker the files it has used and asks it to check; what it finds shows
 * at the next launch.
 *
 * Not on a development host: there Server8000.py serves every edit fresh,
 * and a cache in front of it would hide them. `?sw` registers it anyway, to
 * try it; a later load without it takes it away again, caches and all.
 */

const CACHE_PREFIX = 'ios6-sim-';
/* Coming back into view checks again, but not more often than this. */
const RECHECK = 10 * 60 * 1000;

function isDevHost(host) {
  return host === 'localhost' || host === '[::1]' || host.endsWith('.local') ||
    /^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

const loaded = () => (document.readyState === 'complete'
  ? Promise.resolve()
  : new Promise((resolve) => window.addEventListener('load', resolve, { once: true })));

async function unregister() {
  const scope = new URL('./', document.baseURI).href;
  const registrations = await navigator.serviceWorker.getRegistrations();
  const ours = registrations.filter((registration) => registration.scope === scope);
  if (!ours.length) return;
  await Promise.all(ours.map((registration) => registration.unregister()));
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)));
}

/* Every file this page has fetched, for the worker to keep. */
const usedFiles = () => performance.getEntriesByType('resource')
  .map((entry) => entry.name)
  .filter((url) => url.startsWith(window.location.origin));

/* The Refresh button: have the worker check the server now, and say when it
   has, so the load that follows gets what it found rather than the phone's
   own copy. Resolves at once where no worker answers for the page -- a
   development host, a first visit -- and after `patience` whatever happens:
   a worker from before it knew the question never answers it. */
export function checkForRefresh(patience = 8000) {
  const worker = 'serviceWorker' in navigator ? navigator.serviceWorker.controller : null;
  if (!worker) return Promise.resolve(false);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(false), patience);
    channel.port1.onmessage = () => {
      window.clearTimeout(timer);
      resolve(true);
    };
    try {
      worker.postMessage({ type: 'refresh', urls: usedFiles() }, [channel.port2]);
    } catch {
      window.clearTimeout(timer);
      resolve(false);
    }
  });
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const dev = isDevHost(window.location.hostname) &&
    !new URLSearchParams(window.location.search).has('sw');

  loaded().then(async () => {
    if (dev) {
      await unregister();
      return;
    }
    await navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' });

    /* Asked of whichever worker is active by then: a new one may have
       taken over since. */
    let last = 0;
    const check = () => {
      last = Date.now();
      navigator.serviceWorker.ready
        .then(({ active }) => active && active.postMessage({ type: 'update', urls: usedFiles() }))
        .catch(() => {});
    };
    /* Behind the unlock and the icons flying in, not during them. */
    window.setTimeout(check, 3000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - last > RECHECK) check();
    });
  }).catch(() => {
    /* No worker: the app loads from the network, as it always could. */
  });
}
