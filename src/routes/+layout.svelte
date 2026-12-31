<script lang="ts">
	import '../app.css';
	import { onMount, tick } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { hskFilter, withinHsk } from '$lib/data';
	import { search } from '$lib/search';
	import { searchbar } from '$lib/searchbar.svelte';
	import { scheduleWarm } from '$lib/warm';
	import HoverCard from '$lib/components/HoverCard.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';

	let { data, children } = $props();

	onMount(() => {
		// the app has drawn its own header — the shell's static one (app.html) has served its turn
		document.getElementById('boot')?.remove();
		scheduleWarm();
	});

	let input: HTMLInputElement;
	// On view D the search looks up words in the dictionary, everywhere else characters, unless
	// the page has a use of its own for the field: view G adds what is typed to its picture.
	const inDict = $derived(page.route.id === '/dict');
	const action = $derived(searchbar.action);
	// only the results' own `?q=` is a search — an older graph link carries a setting of its own there
	const searched = (to: { url: URL; route: { id: string | null } } | null) =>
		((to?.route.id === '/' || to?.route.id === '/dict') && to.url.searchParams.get('q')) || '';
	let query = $state(searched(page));

	// the URL is the source of truth, except while the user is typing
	afterNavigate(({ to }) => {
		if (document.activeElement !== input) query = searched(to);
	});

	function showResults() {
		clearTimeout(pending);
		const params = new URLSearchParams();
		if (query.trim()) params.set('q', query.trim());
		if (inDict) {
			const url = resolve('/dict') + (params.size ? `?${params}` : '');
			return goto(url, { replaceState: true, keepFocus: true, noScroll: true });
		}
		// the grid's HSK filter stays while the search changes
		const hsk = page.route.id === '/' && hskFilter(page.url);
		if (hsk) params.set('hsk', String(hsk));
		const url = resolve('/') + (params.size ? `?${params}` : '');
		return goto(url, { replaceState: page.route.id === '/', keepFocus: true, noScroll: true });
	}

	// Every navigation writes the history, and Safari throws once a page does that more than
	// 100 times in 10 seconds — the results would then hang on a stale query until the window
	// passes. So the URL follows the typing only once it pauses.
	const TYPING_PAUSE = 150;
	let pending: ReturnType<typeof setTimeout> | undefined;

	function onSearchInput() {
		clearTimeout(pending);
		if (action) action.input?.();
		else pending = setTimeout(showResults, TYPING_PAUSE);
	}

	function onSearchKey(e: KeyboardEvent) {
		// the Enter that takes a word from the input method (pinyin to 汉字) is not yet the query's
		if (e.isComposing || e.keyCode === 229) return;
		if (action) {
			// the page's own use of the field leaves the URL alone
			if (e.key === 'Enter') query = action.submit(query);
			else if (e.key === 'Escape' && query) {
				query = '';
				action.input?.();
			} else if (e.key === 'Escape') input.blur();
			return;
		}
		if (e.key === 'Enter' && inDict) {
			// the words are on the page already, Enter only puts the keyboard away
			showResults();
			input.blur();
		} else if (e.key === 'Enter') {
			const hsk = page.route.id === '/' ? hskFilter(page.url) : null;
			const [first] = query.trim() ? search(data.searchIndex, query).filter((c) => withinHsk(data.guzi, c, hsk)) : [];
			if (first) {
				clearTimeout(pending);
				input.blur();
				goto(resolve('/zeichen/[id]', { id: String(first.rank) }));
			}
		} else if (e.key === 'ArrowDown' && query.trim()) {
			// down into the results, where the arrows move between the tiles and Enter opens one,
			// or on view D into its list of words
			e.preventDefault();
			const shown = page.route.id === (inDict ? '/dict' : '/') && page.url.searchParams.get('q') === query.trim();
			(shown ? Promise.resolve() : showResults().then(tick)).then(() =>
				document.querySelector<HTMLElement>(inDict ? '#inhalt .words a' : '#inhalt .grid a')?.focus()
			);
		} else if (e.key === 'Escape') {
			if (query) {
				query = '';
				showResults();
			} else {
				input.blur();
			}
		}
	}

	// our own in place of the browser's, which differs from one to the next; Escape does the same
	function clearSearch() {
		query = '';
		if (action) action.input?.();
		else showResults();
		input.focus();
	}

	function onGlobalKey(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		const typing = el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
		if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
			e.preventDefault();
			input.focus();
			input.select();
		}
	}

	// The graph uses every bit of room it gets, so on its page the whole shell opens up to the
	// screen — header included, or the page would no longer line up with it.
	// The export view, which shows a whole sheet of cards, is just as hungry.
	// The reading pages stay bounded.
	const shellWidth = $derived(page.route.id?.startsWith('/graph') || page.route.id === '/export' ? 'none' : null);

	const credited = $derived(page.route.id === '/' || page.route.id === '/zeichen/[id]' || page.route.id === '/graph');

	const nav = [
		{ href: resolve('/'), label: 'Zeichen', active: (id: string | null) => id === '/' || !!id?.startsWith('/zeichen') },
		{ href: resolve('/dict'), label: 'Wörter', active: (id: string | null) => id === '/dict' },
		{
			href: resolve('/graph'),
			label: 'Graph',
			active: (id: string | null) => !!id?.startsWith('/graph') || id === '/export'
		},
		{ href: resolve('/about'), label: 'About', active: (id: string | null) => id === '/about' }
	];
</script>

<svelte:window onkeydown={onGlobalKey} />

<a class="skip" href="#inhalt">Zum Inhalt springen</a>

<header style:--page={shellWidth}>
	<div class="bar">
		<a class="brand" href={resolve('/')} aria-label="Guzi – Startseite">
			<span class="seal" lang="zh-Hans" aria-hidden="true">顾字</span>
			<span class="name">Guzi</span>
		</a>

		<search>
			<label class="visually-hidden" for="suche"
				>{action?.label ?? (inDict ? 'Im Wörterbuch suchen' : 'Zeichen suchen')}</label
			>
			<input
				id="suche"
				type="search"
				placeholder={action?.placeholder ??
					(inDict ? 'Wörterbuch: 老师, laoshi, lao3shi1, Lehrer …' : 'Zeichen: 字, zi, zi4, Schriftzeichen, 393 …')}
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				bind:this={input}
				bind:value={query}
				oninput={onSearchInput}
				onkeydown={onSearchKey}
			/>
			{#if query}
				<button type="button" class="clear" tabindex="-1" aria-label="Suche leeren" onclick={clearSearch}>
					<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" /></svg>
				</button>
			{:else}
				<kbd aria-hidden="true">/</kbd>
			{/if}
		</search>

		<nav aria-label="Hauptnavigation">
			{#each nav as item (item.href)}
				<a href={item.href} aria-current={item.active(page.route.id) ? 'page' : undefined}>
					{item.label}
				</a>
			{/each}
			<ThemeToggle />
		</nav>
	</div>
</header>

<main id="inhalt" style:--page={shellWidth}>
	{@render children()}
</main>

<!-- The credit belongs with Guder's characters, not under every page. Over the long list it
     stays in sight. An entry or the graph gets it on a phone only, where the page scrolls
     and the credit closes it. -->
{#if credited}
	<footer class:floating={page.route.id === '/'} style:--page={shellWidth}>
		<p>
			Alle Etymographien stammen von <a href={data.guzi.meta.source} rel="external">Prof. Dr. Andreas Guder</a>.
		</p>
	</footer>
{/if}

<HoverCard guzi={data.guzi} />

<style>
	.skip {
		position: absolute;
		left: calc(0.5rem + env(safe-area-inset-left));
		top: -4rem;
		z-index: 20;
		padding: 0.5rem 0.75rem;
		background: var(--surface);
		border-radius: var(--radius);
	}
	.skip:focus {
		top: 0.5rem;
	}

	/* Opaque, like the footer. The bar used to be frosted glass, 88% of the page colour over a
	   backdrop blur, and wherever the blur did not land — an in-app browser on a web view that
	   leaves it out — the 88% was left as plain transparency and the page read straight through
	   the bar. In the dark theme that shows as pale ghosts of the passing text, and under the
	   status bar, where the safe-area inset pads the bar out, as a strip of the scrolling page. */
	header {
		position: sticky;
		top: 0;
		z-index: 10;
		background: var(--bg);
		border-bottom: 1px solid var(--line);
	}
	.bar {
		max-width: var(--page);
		margin: 0 auto;
		padding: calc(0.6rem + env(safe-area-inset-top)) calc(var(--gutter) + env(safe-area-inset-right)) 0.6rem
			calc(var(--gutter) + env(safe-area-inset-left));
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.75rem 1.25rem;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		color: var(--ink);
		text-decoration: none;
	}
	.seal {
		background: var(--accent);
		color: var(--surface);
		border-radius: 6px;
		/* Reversed out of the accent, the Ming face at this size needs the bold cut to stay
		   readable; and since Han ink sits low in the em box, the plate is padded lopsidedly
		   so the two glyphs — not their line box — end up centred. */
		display: inline-block;
		font-size: var(--text-lg);
		font-weight: 700;
		line-height: 1;
		padding: 0.25em 0.35em 0.42em;
		white-space: nowrap;
	}
	.name {
		font-family: var(--font-prose);
		font-size: var(--text-xl);
		font-weight: 600;
		letter-spacing: 0.01em;
	}

	search {
		--field: 2.4rem;
		position: relative;
		max-width: 34rem;
		width: 100%;
		justify-self: center;
	}
	input {
		width: 100%;
		font: inherit;
		color: inherit;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 999px;
		height: var(--field);
		padding: 0 var(--field) 0 1rem;
	}
	input::-webkit-search-cancel-button {
		-webkit-appearance: none;
		appearance: none;
	}
	input::placeholder {
		color: var(--muted);
	}
	input:focus-visible {
		outline-offset: 0;
		border-radius: 999px;
	}
	/* The key hint and the clear button share one slot, a circle concentric with the pill's
	   round end, so either sits as far in from the edge as it is from top and bottom. */
	kbd,
	.clear {
		position: absolute;
		top: calc((var(--field) - var(--slot)) / 2);
		right: calc((var(--field) - var(--slot)) / 2);
		display: grid;
		place-items: center;
		width: var(--slot);
		height: var(--slot);
		color: var(--muted);
	}
	kbd {
		--slot: 1.5rem;
		font: var(--text-xs)/1 var(--font-ui);
		border: 1px solid var(--line);
		border-radius: 999px;
		pointer-events: none;
	}
	input:focus + kbd {
		display: none;
	}
	.clear {
		--slot: 1.5rem;
		padding: 0;
		border: 0;
		border-radius: 999px;
		background: none;
		cursor: pointer;
	}
	.clear:hover {
		color: var(--accent);
		background: var(--accent-soft);
	}
	.clear svg {
		width: 0.7rem;
		height: 0.7rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}

	nav {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}
	/* as tall as the theme toggle beside them */
	nav a {
		display: inline-flex;
		align-items: center;
		height: 2.1rem;
		color: var(--muted);
		text-decoration: none;
		padding: 0 0.6rem;
		border: 1px solid transparent;
		border-radius: 6px;
	}
	nav a:hover,
	nav a[aria-current] {
		color: var(--ink);
	}
	nav a[aria-current] {
		background: var(--accent-soft);
		border-color: color-mix(in srgb, var(--accent) 30%, var(--accent-soft));
	}
	/* a column of its own, so a page can let one of its parts take up the rest of the screen */
	main {
		flex: 1 0 auto;
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: var(--page);
		margin: 0 auto;
		padding: 1.5rem calc(var(--gutter) + env(safe-area-inset-right)) 1.5rem
			calc(var(--gutter) + env(safe-area-inset-left));
	}

	footer {
		background: var(--bg);
		border-top: 1px solid var(--line);
		color: var(--muted);
		font-size: var(--text-sm);
	}
	footer:not(.floating) {
		display: none;
	}
	footer.floating {
		position: sticky;
		bottom: 0;
		z-index: 10;
	}
	footer p {
		max-width: var(--page);
		margin: 0 auto;
		padding: 0.6rem calc(var(--gutter) + env(safe-area-inset-right)) calc(0.6rem + env(safe-area-inset-bottom))
			calc(var(--gutter) + env(safe-area-inset-left));
		text-align: center;
	}

	@media (max-width: 40rem) {
		.bar {
			/* the nav takes what the brand leaves, and may shrink with it */
			grid-template-columns: auto minmax(0, 1fr);
			column-gap: 0.5rem;
		}
		/* on a screen too narrow even for that it breaks its line, not the page's width */
		nav {
			justify-content: end;
			flex-wrap: wrap;
		}
		/* brand and nav share a phone's line only if the links give up some of their padding */
		nav a {
			padding-inline: 0.45rem;
		}
		search {
			grid-row: 2;
			grid-column: 1 / -1;
			max-width: none;
		}
		kbd {
			display: none;
		}
		/* the two-line header has taken its share of the screen already */
		main {
			padding-top: 1rem;
		}
		footer:not(.floating) {
			display: block;
		}
	}

	/* Most phones: the seal alone stands for the brand, so the nav keeps to one line beside it.
	   Four items and the theme toggle take some 300 px, which leaves the name no room below 28rem. */
	@media (max-width: 28rem) {
		.name {
			display: none;
		}
		nav a {
			padding-inline: 0.35rem;
		}
	}
	/* an old, small phone: the links give up more of their padding as well */
	@media (max-width: 23rem) {
		nav a {
			padding-inline: 0.25rem;
		}
	}
</style>
