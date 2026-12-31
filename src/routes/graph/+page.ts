import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { neighbours } from '$lib/graph';
import type { PageLoad } from './$types';

// Asked for no character, the graph starts at a random one with a picture neither bare nor
// crowded, and puts it in the address so the start can be shared like any other step.
export const load: PageLoad = async ({ url, parent }) => {
	if (url.searchParams.has('z')) return;
	const { guzi } = await parent();
	const pool = guzi.characters.filter((c) => {
		const n = neighbours(guzi, c.rank, {}).size;
		return n >= 6 && n <= 12;
	});
	const start = pool[Math.floor(Math.random() * pool.length)];
	redirect(307, `${resolve('/graph')}?z=${start.rank}`);
};
