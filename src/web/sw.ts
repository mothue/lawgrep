// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Lets the published site open without a connection: the app itself, and the laws that were read before.
// Whatever can be reached comes from the site, so a reader who is online never gets an old law from here.
// Searching the texts stays online: its files number the articles, and must all be of the same week.
import { FORMAT } from "../law/manifest.ts";
import { type AppFiles, isKept, KEPT_FILES } from "./offline.ts";

interface ExtendableEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  request: Request;
  respondWith(response: Promise<Response>): void;
}
// The types of the page do not know service workers
const sw = self as unknown as {
  registration: ServiceWorkerRegistration;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener<E>(type: string, listener: (event: E) => void): void;
};

declare const APP_FILES: AppFiles;
declare const APP_VERSION: string;

// Other sites of the same owner share the storage, so all names begin with ours
const APP = `lawgrep-app-${APP_VERSION}`;
const READ = `lawgrep-read-${FORMAT}`;
const root = sw.registration.scope;

/** Files of two builds do not fit together, and for some minutes after a release the site may still send old ones */
async function fetchExact(path: string, integrity: string) {
  const get = (cache: RequestCache) => fetch(root + path, { integrity, cache });
  return get("default").catch(() => get("reload"));
}

sw.addEventListener<ExtendableEvent>("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(APP);
    await Promise.all(Object.entries(APP_FILES).map(async ([path, integrity]) => cache.put(root + path, await fetchExact(path, integrity))));
    await sw.skipWaiting();
  })());
});

sw.addEventListener<ExtendableEvent>("activate", (e) => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith("lawgrep-") && name !== APP && name !== READ) await caches.delete(name);
    await sw.clients.claim();
  })());
});

/** Any address shows the app, which works out by itself what to show. Its files are looked up from the root. */
async function appPage() {
  const page = await (await caches.open(APP)).match(`${root}index.html`);
  if (!page) return Response.error();
  const html = (await page.text()).replace(/<base [^>]*>/, () => `<base href="${root}">`);
  return new Response(html, { headers: { "Content-Type": "text/html;charset=utf-8" } });
}

async function keep(url: string, response: Response) {
  const cache = await caches.open(READ);
  // Put at the end again, so that the first ones are those not read for longest
  await cache.delete(url);
  await cache.put(url, response);
  const all = await cache.keys();
  for (const old of all.slice(0, Math.max(0, all.length - KEPT_FILES))) await cache.delete(old);
}

async function online(e: FetchEvent, cacheName: string) {
  const { url } = e.request;
  const saved = async () => (await caches.open(cacheName)).match(url);
  try {
    const response = await fetch(e.request);
    if (!response.ok) return (await saved()) ?? response;
    // A full disk must not keep anyone from reading
    if (cacheName === READ) e.waitUntil(keep(url, response.clone()).catch(() => {}));
    return response;
  } catch {
    return (await saved()) ?? Response.error();
  }
}

sw.addEventListener<FetchEvent>("fetch", (e) => {
  const { method, mode, url } = e.request;
  if (method !== "GET" || !url.startsWith(root)) return;
  const path = url.slice(root.length).replace(/[?#].*/, "");
  if (mode === "navigate") e.respondWith(fetch(e.request).catch(appPage));
  else if (path in APP_FILES) e.respondWith(online(e, APP));
  else if (isKept(path)) e.respondWith(online(e, READ));
});
