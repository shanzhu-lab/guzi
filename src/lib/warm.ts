/**
 * Warms the service worker's cache with the heavyweight on-use files — the stroke outlines and
 * the two HanDeDict files, some 10 MB decoded — once the launch is long past. They used to be
 * precached on install, which put their download and disk writes into exactly the launch that
 * installs or updates the worker (`src/service-worker.ts`). Fetched here instead, they pass
 * through the worker's `respond`, which keeps them, and view D and the stroke colours still work
 * offline from the first idle moment on.
 */
import dictUrl from '../../data/handedict.json?url';
import digestUrl from '../../data/handedict-zeichen.json?url';
import strokesUrl from '../../data/strokes.json?url';

/** How long after mount the warm-up starts: well clear of the launch and the first interaction. */
const AFTER = 5_000;

export function scheduleWarm() {
	if (!('serviceWorker' in navigator)) return;
	setTimeout(async () => {
		// Without a worker in control the fetches would prime nothing but the HTTP cache — a plain
		// website visit is not made to pay 10 MB for an app it has not installed. The first
		// controlled launch (any launch after the one that registered the worker) does the warming.
		if (!navigator.serviceWorker.controller) return;
		try {
			// what the worker already keeps is not read off disk again — launches after the first
			// controlled one find everything in place and do nothing
			const key = (await caches.keys()).find((k) => k.startsWith('guzi-'));
			const cache = key ? await caches.open(key) : null;
			// one after the other, so the warming never crowds out a fetch the user is waiting on
			for (const url of [dictUrl, digestUrl, strokesUrl]) {
				if (cache && (await cache.match(url))) continue;
				// consumed and dropped: the worker caches its own clone of the response
				await (await fetch(url)).blob();
			}
		} catch {
			// offline, or no Cache Storage (a private window) — the next launch warms
		}
	}, AFTER);
}
