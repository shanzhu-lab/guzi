<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { hskFilter, withinHsk, type HskLevel } from '$lib/data';
	import { search } from '$lib/search';
	import { loadDictionary, searchDictionary, type Dictionary } from '$lib/dict';
	import CharTile from '$lib/components/CharTile.svelte';
	import DictCredit from '$lib/components/DictCredit.svelte';
	import DictEntries from '$lib/components/DictEntries.svelte';
	import DictHelp from '$lib/components/DictHelp.svelte';

	let { data } = $props();

	// while searching, only the best hits are rendered so typing stays instant
	const PAGE = 240;

	const query = $derived(page.url.searchParams.get('q')?.trim() ?? '');
	// The slider runs 1 … 6, 7–9 and Alle; the levels are cumulative, so „3“ shows everything
	// up to HSK 3, 7–9 the whole HSK list, and Alle every character, on the list or not. While
	// it is dragged the grid follows at once, but the URL only once it is let go — Safari throws
	// on too many history writes in a row.
	const LABELS = ['1', '2', '3', '4', '5', '6', '7–9', 'Alle'];
	const ALL = LABELS.length;
	const toSlider = (level: HskLevel | null) => level ?? ALL;
	// follows the URL, and runs ahead of it while the slider is dragged
	let slider = $derived(toSlider(hskFilter(page.url)));
	// the level last written to the URL, so letting go without a change writes nothing
	let committed = $derived(toSlider(hskFilter(page.url)));
	const hsk = $derived(slider === ALL ? null : (slider as HskLevel));
	const found = $derived(search(data.searchIndex, query));
	const hits = $derived(found.filter((c) => withinHsk(data.guzi, c, hsk)));

	function commitHsk() {
		committed = slider;
		const params = new URLSearchParams(page.url.searchParams);
		if (hsk) params.set('hsk', String(hsk));
		else params.delete('hsk');
		goto(resolve('/') + (params.size ? `?${params}` : ''), { replaceState: true, noScroll: true, keepFocus: true });
	}
	function levelAt(e: PointerEvent) {
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const at = Math.floor(((e.clientX - box.left) / box.width) * ALL) + 1;
		return Math.min(ALL, Math.max(1, at));
	}
	function onPointerDown(e: PointerEvent) {
		if (e.button !== 0) return;
		// a drag off the track would otherwise select the text beside it, and the focus that the
		// default would have given the track has to be handed over by hand
		e.preventDefault();
		const track = e.currentTarget as HTMLElement;
		track.setPointerCapture(e.pointerId);
		track.focus();
		slider = levelAt(e);
	}
	function onPointerMove(e: PointerEvent) {
		if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) slider = levelAt(e);
	}
	function onPointerUp() {
		if (slider !== committed) commitHsk();
	}
	function onKey(e: KeyboardEvent) {
		const to = {
			ArrowLeft: slider - 1,
			ArrowDown: slider - 1,
			ArrowRight: slider + 1,
			ArrowUp: slider + 1,
			Home: 1,
			End: ALL
		}[e.key];
		if (to === undefined) return;
		e.preventDefault();
		slider = Math.min(ALL, Math.max(1, to));
	}
	// The arrows move between the tiles as they sit in the grid, Enter opens one (it is a link).
	// Up from the top row, or Escape, goes back to the search.
	function onGridKey(e: KeyboardEvent) {
		const tiles = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(':scope > a')];
		const at = tiles.indexOf(e.target as HTMLElement);
		if (at < 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
		// as many to a row as sit level with the first
		const second = tiles.findIndex((t) => t.offsetTop !== tiles[0].offsetTop);
		const perRow = second < 0 ? tiles.length : second;
		const row = (i: number) => Math.floor(i / perRow);
		const last = tiles.length - 1;
		let to = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - perRow, ArrowDown: at + perRow }[e.key];
		if (e.key === 'Escape' || (e.key === 'ArrowUp' && to! < 0)) {
			e.preventDefault();
			document.getElementById('suche')?.focus();
			return;
		}
		if (to === undefined) return;
		e.preventDefault();
		// down into a shorter last row lands on its last tile
		if (to > last) to = row(last) > row(at) ? last : at;
		tiles[Math.max(0, to)].focus();
	}
	let showAll = $state(false);
	$effect(() => {
		void query;
		showAll = false;
	});
	const shown = $derived(query && !showAll ? hits.slice(0, PAGE) : hits);

	// The full grid arrives in idle-time slices: the launch renders only the first, so first
	// paint does not sit behind all ~2,400 tiles — on a phone they are most of the blank
	// launch. The budget only ever grows; once the whole list has been rendered, clearing a
	// search brings it back in one piece. (`content-visibility` is no way out, see CharTile.)
	let budget = $state(PAGE);
	const visible = $derived(shown.slice(0, budget));
	$effect(() => {
		if (budget >= shown.length) return;
		const grow = () => (budget = Math.min(budget + 4 * PAGE, shown.length));
		// Safari has requestIdleCallback only since 18 — a short timeout keeps older iOS growing.
		if ('requestIdleCallback' in window) {
			const id = requestIdleCallback(grow);
			return () => cancelIdleCallback(id);
		}
		const id = setTimeout(grow, 40);
		return () => clearTimeout(id);
	});

	// Under the characters, the words of view D that fit the query: the best few, and a link to
	// all of them there. The dictionary is fetched with the first query, not with the list.
	const WORDS = 10;
	let dict = $state.raw<Dictionary | null>(null);
	$effect(() => {
		if (!query || dict) return;
		let live = true;
		loadDictionary().then((d) => {
			if (live) dict = d;
		});
		return () => {
			live = false;
		};
	});
	const words = $derived(dict && query ? searchDictionary(dict, query) : []);
	const inDict = $derived(`${resolve('/dict')}?${new URLSearchParams({ q: query })}`);
</script>

<svelte:head>
	<title>{query ? `„${query}“ – Guzi` : 'Guzi 顾字 – Hanzi-Explorer'}</title>
	<meta
		name="description"
		content="Die {data.guzi.meta
			.count} häufigsten chinesischen Schriftzeichen mit den Etymographien von Prof. Dr. Andreas Guder – durchsuchbar und vernetzt."
	/>
</svelte:head>

{#if !query}
	<section class="intro">
		<h1>Die {data.guzi.meta.count} häufigsten Schriftzeichen</h1>
		<p>
			Geordnet nach Häufigkeit, erklärt durch die <i>Etymographien</i> von
			<a href={data.guzi.meta.source} rel="external">Prof. Dr. Andreas Guder</a>: Woher kommt ein Zeichen, was bedeuten
			seine Teile, und mit welchen anderen hängt es zusammen?
		</p>
	</section>
{:else}
	<h1 class="results" aria-live="polite">
		{#if hits.length}
			{hits.length} Treffer für „{query}“
		{:else}
			Keine Treffer für „{query}“
		{/if}
	</h1>
	{#if !hits.length}
		<p class="hint">
			Gesucht wird nach Zeichen (字, auch Langzeichen), Pinyin mit oder ohne Ton (<i>zi</i>,
			<i>zi4</i>), deutscher Bedeutung und Häufigkeitsrang.
		</p>
	{/if}
{/if}

<!-- gone when the search finds no character at all; kept when only the filter empties the
     grid, as it is the way to widen it again -->
{#if !query || found.length}
	<div class="hsk">
		<span id="hsk-label">Filtern nach HSK 3.0 (2025) Stufe:</span>
		<!-- a slider of its own, not <input type=range>: iOS moves that only by its thumb, while
	     this one takes a tap or a drag anywhere on the track, with the levels written inside it -->
		<div
			class="slider"
			role="slider"
			tabindex="0"
			aria-labelledby="hsk-label"
			aria-valuemin={1}
			aria-valuemax={ALL}
			aria-valuenow={slider}
			aria-valuetext={hsk ? `bis HSK-Stufe ${LABELS[hsk - 1]}` : 'Alle Zeichen'}
			style:--steps={ALL}
			style:--fill={slider / ALL}
			onpointerdown={onPointerDown}
			onpointermove={onPointerMove}
			onpointerup={onPointerUp}
			onpointercancel={onPointerUp}
			onkeydown={onKey}
			onkeyup={() => slider !== committed && commitHsk()}
		>
			{#each LABELS as label, i (label)}
				<span class:on={i < slider}>{label}</span>
			{/each}
		</div>
		{#if hsk && !query}
			<span class="count">
				{hits.length} der {data.guzi.hskUpTo[hsk]}
				<!-- on a phone the level is dropped: the slider beside it says which one is chosen -->
				<span class="level">HSK {LABELS[hsk - 1]}</span> Zeichen sind unter den {data.guzi.meta.count}
				häufigsten.
			</span>
		{/if}
	</div>
{/if}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="grid" onkeydown={onGridKey}>
	{#each visible as c (c.rank)}
		<CharTile {c} />
	{/each}
</div>

{#if shown.length < hits.length}
	<p class="more">
		<button type="button" onclick={() => (showAll = true)}>Alle {hits.length} Treffer anzeigen</button>
	</p>
{/if}

{#if dict && words.length}
	<section class="dict" aria-labelledby="woerter">
		<h2 id="woerter">
			{#if words.length > WORDS}
				{WORDS} von {words.length.toLocaleString('de-DE')} Wörterbucheinträgen
			{:else}
				{words.length} {words.length === 1 ? 'Wörterbucheintrag' : 'Wörterbucheinträge'}
			{/if}
			für „{query}“
		</h2>
		<!-- the sources and what the icons do, as over the words of view D -->
		<div class="credit">
			<p><DictCredit /></p>
			<DictHelp />
		</div>
		<div class="entries"><DictEntries guzi={data.guzi} meta={dict.meta} entries={words.slice(0, WORDS)} /></div>
		{#if words.length > WORDS}
			<a class="all" href={inDict}>Alle {words.length.toLocaleString('de-DE')} Einträge im Wörterbuch →</a>
		{/if}
	</section>
{/if}

<style>
	.intro {
		max-width: 44rem;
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
	h1.results {
		font-size: 1.15rem;
		font-family: var(--font-ui);
		font-weight: 600;
		margin-bottom: 1rem;
	}
	.hint {
		color: var(--muted);
		max-width: 40rem;
	}
	/* The slider takes taps across a finger-high strip but draws a slimmer pill in the middle
	   of it, split into one cell per level. A soft accent fills it from the left and ends in a
	   rounded end halfway between the chosen level's number and the next. */
	.hsk {
		--hit: 2.75rem;
		--pill: 1.75rem;
		--pad: 3px;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 1.2rem;
		margin-bottom: 1rem;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.slider {
		--dot: calc(var(--pill) - 2 * var(--pad));
		position: relative;
		display: grid;
		grid-template-columns: repeat(var(--steps), 1fr);
		width: min(20rem, 100%);
		height: var(--hit);
		cursor: pointer;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
		-webkit-tap-highlight-color: transparent;
	}
	.slider::before,
	.slider::after {
		content: '';
		position: absolute;
		border-radius: 999px;
	}
	.slider::before {
		inset: calc((var(--hit) - var(--pill)) / 2) 0;
		border: 1px solid var(--line);
		background: var(--surface);
	}
	.slider::after {
		top: calc((var(--hit) - var(--dot)) / 2);
		left: var(--pad);
		width: min(100% * var(--fill), 100% - 2 * var(--pad));
		height: var(--dot);
		background: var(--accent-soft);
		transition: width 0.12s ease-out;
	}
	.slider:focus-visible {
		outline: none;
	}
	.slider:focus-visible::before {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.slider span {
		position: relative;
		z-index: 1;
		display: grid;
		place-items: center;
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
	}
	.slider .on {
		color: var(--accent);
	}
	@media (prefers-reduced-motion: reduce) {
		.slider::after {
			transition: none;
		}
	}
	/* a phone has no width to spare beside the track, so it gets the whole line */
	@media (max-width: 40rem) {
		.slider {
			width: 100%;
		}
		.count .level {
			display: none;
		}
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
		gap: 0.6rem;
	}
	/* a phone fits two tiles of that width and leaves the rest unused: three, a little slimmer */
	@media (max-width: 30rem) {
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 0.5rem;
		}
	}
	/* narrower than any phone of the last ten years: three tiles would be slivers */
	@media (max-width: 17rem) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	/* a card as view Z's words, as wide as the grid over it */
	.dict {
		margin-top: 2rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 1rem 1.6rem 1.1rem;
		box-shadow: var(--shadow);
		overflow: clip;
	}
	.dict h2 {
		font-size: var(--text-sm);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
		margin: 0;
	}
	.dict .credit {
		margin: 0.3rem 0 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.dict .credit p {
		margin: 0;
	}
	/* the rows' hairlines reach the card's edges */
	.entries {
		margin: 0.6rem -1.6rem 0;
		border-top: 1px solid var(--line);
	}
	.entries:last-child {
		margin-bottom: -1.1rem;
	}
	.entries:not(:last-child) {
		border-bottom: 1px solid var(--line);
	}
	.all {
		display: block;
		width: fit-content;
		padding-block: 0.8rem;
		margin-bottom: -1.1rem;
		font-size: var(--text-sm);
		color: var(--muted);
		text-decoration: none;
	}
	.all:hover,
	.all:focus-visible {
		color: var(--accent);
	}
	@media (max-width: 40rem) {
		.dict {
			padding: 0.9rem 1.1rem 1rem;
		}
		.entries {
			margin-inline: -1.1rem;
		}
		.entries:last-child,
		.all {
			margin-bottom: -1rem;
		}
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
