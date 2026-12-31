import { error } from '@sveltejs/kit';
import dataUrl from '../../data/characters.json?url';
import signifika from '../../data/signifika.json';
import hsk from '../../data/hsk.json';
import historicalUrl from '../../data/historical.json?url';
import { buildIndex, type Characters, type HistoricalList, type HskList } from '$lib/data';
import { buildSearchIndex } from '$lib/search';
import type { LayoutLoad } from './$types';

// Pure client-side SPA: the dataset is a static JSON asset fetched once at startup.
export const ssr = false;

export const load: LayoutLoad = async ({ fetch }) => {
	const [res, hist] = await Promise.all([fetch(dataUrl), fetch(historicalUrl)]);
	if (!res.ok) error(res.status, 'Die Zeichendaten konnten nicht geladen werden.');
	if (!hist.ok) error(hist.status, 'Die historischen Formen konnten nicht geladen werden.');
	const guzi = buildIndex(
		(await res.json()) as Characters,
		signifika,
		hsk as HskList,
		(await hist.json()) as HistoricalList
	);
	return { guzi, searchIndex: buildSearchIndex(guzi) };
};
