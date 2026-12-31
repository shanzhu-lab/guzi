import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';
import { software } from './scripts/software.ts';

export default defineConfig(({ mode }) => {
	// Set BASE_PATH (e.g. "/guzi") when hosting below a sub-path, such as GitHub project pages.
	// Read from the environment or an .env file.
	const { BASE_PATH = '' } = loadEnv(mode, '.', 'BASE_PATH');

	return {
		// the datasets and the notices live outside src/, which is all the dev server hands out by default
		server: { fs: { allow: ['data', 'notices'] } },
		plugins: [
			software(
				['@sveltejs/kit', 'clsx', 'd3-dispatch', 'd3-force', 'd3-quadtree', 'd3-timer', 'svelte'],
				[{ name: 'Lucide', license: 'ISC AND MIT', file: 'notices/lucide.txt' }]
			),
			sveltekit({
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
				},

				// Pure client-side SPA: `/` is prerendered as an empty shell (index.html) and every
				// other URL is served by the fallback page, which boots the same client-side router.
				// `404.html` is what GitHub Pages serves for unknown paths; Netlify and Cloudflare
				// Pages pick it up as well.
				adapter: adapter({ fallback: '404.html' }),

				// `relative: false` pins every emitted URL to the base path instead of writing it
				// relative to the page it sits on. The sub-path `/guzi` is final, and the
				// relative form only resolves when the shell is served at its own depth — which
				// breaks the moment the service worker hands the same shell to a deep link.
				paths: { base: BASE_PATH as '' | `/${string}`, relative: false }
			})
		]
	};
});
