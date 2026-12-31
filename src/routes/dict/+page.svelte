<script lang="ts">
	import { page } from '$app/state';
	import { loadDictionary, searchDictionary, type Dictionary } from '$lib/dict';
	import DictCredit from '$lib/components/DictCredit.svelte';
	import DictEntries from '$lib/components/DictEntries.svelte';
	import DictHelp from '$lib/components/DictHelp.svelte';

	let { data } = $props();
	const guzi = $derived(data.guzi);

	// only so many entries are rendered at first, so typing stays instant
	const PAGE = 50;

	const query = $derived(page.url.searchParams.get('q')?.trim() ?? '');

	// Fetched on the first visit, some 6 MB over the network. Raw state: a deep proxy over 160,000
	// entries would cost more than the search itself.
	let dict = $state.raw<Dictionary | null>(null);
	let failed = $state(false);
	$effect(() => {
		loadDictionary().then((d) => {
			dict = d;
			failed = !d;
		});
	});

	const hits = $derived(dict && query ? searchDictionary(dict, query) : []);
	let shown = $state(PAGE);
	$effect(() => {
		void query;
		shown = PAGE;
	});

	const count = (n: number) => n.toLocaleString('de-DE');
</script>

<svelte:head>
	<title>{query ? `„${query}“ im Wörterbuch – Guzi` : 'Wörterbuch – Guzi'}</title>
</svelte:head>

<!-- one column, as the entries of view Z -->
<div class="page">
	{#if !query}
		<section class="intro">
			<h1>Wörterbuch</h1>
			<p>Geben Sie Hanzi, Pinyin oder deutsche Wörter im Suchfeld ein.</p>
		</section>
	{:else if dict}
		<h1 class="results" aria-live="polite">
			{#if hits.length}
				{count(hits.length)} {hits.length === 1 ? 'Eintrag' : 'Einträge'} für „{query}“
			{:else}
				Keine Einträge für „{query}“
			{/if}
		</h1>
	{/if}

	{#if failed}
		<p class="status">Das Wörterbuch konnte nicht geladen werden.</p>
	{:else if !dict}
		<p class="status" aria-live="polite">Das Wörterbuch wird geladen …</p>
	{:else if hits.length}
		<!-- the sources and what the icons do, as over the words of view Z -->
		<div class="credit">
			<p><DictCredit /></p>
			<DictHelp />
		</div>
		<div class="words"><DictEntries {guzi} meta={dict.meta} entries={hits.slice(0, shown)} /></div>
		{#if shown < hits.length}
			<p class="more">
				<button type="button" onclick={() => (shown += PAGE * 4)}>Weitere Einträge anzeigen</button>
			</p>
		{/if}
	{/if}
</div>

<style>
	.page {
		width: 100%;
		max-width: 52rem;
		margin: 0 auto;
	}
	.intro {
		margin-bottom: 1.5rem;
	}
	h1 {
		font-family: var(--font-prose);
		font-size: clamp(1.5rem, 1.1rem + 1.6vw, 2.1rem);
	}
	.intro p {
		color: var(--muted);
		margin: 0.6rem 0 0;
	}
	/* in the type of the intro, between the heading and the words */
	.credit {
		color: var(--muted);
		margin: 0 0 1rem;
	}
	.credit p {
		margin: 0 0 0.3rem;
	}
	h1.results {
		font-size: 1.15rem;
		font-family: var(--font-ui);
		font-weight: 600;
		margin-bottom: 1rem;
	}
	.status {
		color: var(--muted);
	}

	/* one card, an entry to a row, and the tint of the entry under the pointer kept within its corners */
	.words {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		overflow: clip;
	}

	.more {
		text-align: center;
		margin-top: 1.5rem;
	}
	.more button {
		font: inherit;
		color: var(--accent);
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 0.5rem 1.2rem;
		cursor: pointer;
	}
	.more button:hover {
		border-color: var(--accent);
	}
</style>
