/* Chrome/Edge installation and offline startup. PWA support is deliberately
   independent from the app boot path: a registration failure must never stop
   the symbol browser from loading as a normal website. */

function afterWindowLoad() {
  if (document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener("load", resolve, { once: true });
  });
}

async function warmOfflineCache(registration) {
  await afterWindowLoad();

  // The first page load is not yet controlled by the new worker. Tell the
  // active worker which same-origin resources that load actually used so an
  // installed app can reopen offline immediately, without a second visit.
  const urls = performance.getEntriesByType("resource")
    .map((entry) => entry.name);

  const ready = await navigator.serviceWorker.ready;
  const worker = ready.active || registration.active;
  worker?.postMessage({ type: "CACHE_URLS", urls });
}

export function registerPwa() {
  if (!("serviceWorker" in navigator)) return;

  navigator.serviceWorker
    .register("./service-worker.js", { scope: "./" })
    .then((registration) => warmOfflineCache(registration))
    .catch((error) => {
      console.warn("Offline app support could not be enabled.", error);
    });
}
