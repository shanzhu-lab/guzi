/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />

import { base, build, files, prerendered, version } from '$service-worker';

// In a worker `self` is the worker's global scope; TypeScript can't tell from the file alone.
const sw = self as unknown as ServiceWorkerGlobalScope;

// Guzi shares its origin with the rest of shanzhu.de, so everything it puts in Cache Storage
// is named for it. Each build gets a cache of its own, and the old one is thrown out on activate.
const CACHE = `guzi-${version}`;

/**
 * The page every URL boots from. A deep link such as /guzi/zeichen/503 has no file of its own —
 * SvelteKit's client router builds the page — so the shell is what a navigation is answered with.
 *
 * This is the prerendered index rather than the adapter's 404.html fallback, because the host
 * serves that fallback with a 404 status, which `cache.addAll` treats as a failed install. The
 * index is a plain 200, and `paths.relative: false` (vite.config.ts) is what lets it boot from
 * any depth, so the two files are interchangeable here.
 */
const SHELL = `${base}/`;

/**
 * Not fetched on install, but kept the first time something fetches them, as `respond` keeps
 * whatever comes from the network:
 *
 * - The 3,500 drawings of the historical forms, some 15 MB, of which view Z shows a handful at
 *   a time. Precached, they made every deploy's install thousands of requests long, too long for
 *   iOS to finish before the app was closed again, so it started over on every launch. Offline,
 *   a drawing not yet seen is missing.
 * - The heavyweights among the hashed assets — the stroke outlines and the two HanDeDict files,
 *   some 10 MB decoded — which only views Z and D reach for. Precached, their download and disk
 *   writes landed on exactly the launch that installs or updates the worker, right while the
 *   user watches the app boot. The app fetches them back once the launch is idle (`$lib/warm`),
 *   so view D still works offline from the first idle moment on.
 */
const ON_USE = /\/historical\/[^/]+$|\/assets\/(strokes|handedict|handedict-zeichen)\.[^/.]+\.json$/;

/**
 * Everything Guzi needs to boot with no network at all: the shell, the app's code and styles, the
 * static files (icons, manifest) and — the point of the exercise — the ~2.3 MB dataset, which is
 * one of the hashed build assets.
 */
const PRECACHE = [...new Set([SHELL, ...build, ...files, ...prerendered])].filter((path) => !ON_USE.test(path));
const PRECACHED = new Set(PRECACHE);

/**
 * The build's hashed assets can come out of the browser's HTTP cache, since a hashed name never
 * changes its content. Everything else, above all the shell, must come from the server. The host
 * sends `max-age=600`, so within ten minutes of a deploy a plain fetch can return the previous
 * shell, which names chunks the deploy removed. Cached next to this build's chunks, that shell
 * boots a blank page for as long as this version lives.
 */
const HASHED = new Set(build);

sw.addEventListener('install', (event) => {
	const requests = PRECACHE.map((path) => (HASHED.has(path) ? path : new Request(path, { cache: 'reload' })));
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			// Only Guzi's own caches — the neighbours on this origin keep theirs.
			for (const key of await caches.keys()) {
				if (key.startsWith('guzi-') && key !== CACHE) await caches.delete(key);
			}
		})()
	);
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	// A controlled page's requests all pass through here, including ones to the rest of the
	// origin. Those are none of Guzi's business — let the browser handle them as it would.
	if (url.origin !== sw.location.origin || !url.pathname.startsWith(SHELL)) return;

	event.respondWith(respond(request, url));
});

async function respond(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(CACHE);

	// Precached things come straight off disk: instant, and there whether there is a network or
	// not. They are safe to pin because a new deploy ships a new service worker with a new cache.
	// A hashed asset outside the precache (ON_USE) is just as safe once it is in: its name never
	// changes its content.
	const pinned =
		request.mode === 'navigate' ? SHELL : PRECACHED.has(url.pathname) || HASHED.has(url.pathname) ? url.pathname : null;
	if (pinned) {
		const hit = await cache.match(pinned);
		if (hit) return hit;
	}

	try {
		const response = await fetch(request);
		// Keep only a real answer of our own; an error page or an opaque response would poison
		// the cache for as long as this version lives.
		if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
		return response;
	} catch (offline) {
		const hit = await cache.match(request);
		if (hit) return hit;
		throw offline;
	}
}
