/* Generated from the exported app's exact assets. Do not cache Firebase/API data here. */
const VERSION = /* PWA_VERSION */ "";
const ASSETS = /* PWA_ASSETS */ {};
const CACHE_PREFIX = "ninja-scouter-pwa:";
const CACHE = CACHE_PREFIX + VERSION;
const INDEX = "/index.html";

// Expo's scoped package assets contain @ in their URL. Some browsers encode
// it and others do not; canonicalize exactly as the build manifest does.
function canonicalAssetPath(path) {
  try {
    return path.split("/").map(segment => encodeURIComponent(decodeURIComponent(segment))).join("/");
  } catch {
    return null;
  }
}

async function installShell(cleanupOnFailure = true) {
  const cache = await caches.open(CACHE);
  try {
    // Verify bytes, not just HTTP status: a misconfigured SPA host may return
    // index.html for missing JS or font files. Never activate an incomplete build.
    const entries = Object.entries(ASSETS);
    for (let i = 0; i < entries.length; i += 4) {
      await Promise.all(entries.slice(i, i + 4).map(async ([path, expected]) => {
        const response = await fetch(new Request(path, {cache: "reload", credentials: "same-origin"}));
        if (!response.ok || response.redirected) throw new Error("Cannot cache " + path);
        const bytes = await response.clone().arrayBuffer();
        const actual = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
        if (actual !== expected) throw new Error("Unexpected asset content: " + path);
        await cache.put(path, response);
      }));
    }
  } catch (error) {
    if (cleanupOnFailure) await caches.delete(CACHE);
    throw error;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(installShell());
  // Do not skipWaiting. Let an existing match finish on its original app version.
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Only known local static assets and top-level SPA page navigations are handled.
  // Auth, Firebase, TBA, other API requests and all writes remain network-only.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return await cache.match(INDEX) || fetch(request);
    })());
  } else {
    const path = canonicalAssetPath(url.pathname);
    if (!path || !Object.hasOwn(ASSETS, path)) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return await cache.match(path) || fetch(request);
    })());
  }
});

async function shellReady() {
  const cache = await caches.open(CACHE);
  const paths = new Set((await cache.keys()).map(request => canonicalAssetPath(new URL(request.url).pathname)));
  return Object.keys(ASSETS).every(path => paths.has(path));
}

let repair;
self.addEventListener("message", event => {
  const port = event.ports[0];
  if (!port || !["CHECK_SHELL", "REPAIR_SHELL"].includes(event.data?.type)) return;
  event.waitUntil((async () => {
    try {
      if (event.data.type === "REPAIR_SHELL" && !(await shellReady())) {
        repair ||= installShell(false).finally(() => { repair = undefined; });
        await repair;
      }
      port.postMessage({ready: await shellReady(), version: VERSION});
    } catch {
      port.postMessage({ready: false});
    }
  })());
});
