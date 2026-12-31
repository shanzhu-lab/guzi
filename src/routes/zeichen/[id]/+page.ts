import { error } from '@sveltejs/kit';
import { lookup } from '$lib/data';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params, parent }) => {
	const { guzi } = await parent();
	const character = lookup(guzi, params.id);
	if (!character) error(404, `„${params.id}“ gehört nicht zu den ${guzi.meta.count} Zeichen dieser Liste.`);
	return { character };
};
