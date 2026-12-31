import { dev } from '$app/environment';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// a tool for the work on the strokes of view Z, not part of the site
export const load: PageLoad = () => {
	if (!dev) error(404, 'Nicht gefunden.');
};
