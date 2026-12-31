<script lang="ts">
	// A contact sheet of the glyphs of view Z, to look over many at once: each component's strokes
	// in a colour of its own, the strokes no component takes in grey, and each component of today's
	// glyph that has no strokes flagged. Only in `npm run dev`.
	//
	//   /dev/strokes?z=69,41,265    these ranks
	//   /dev/strokes?from=1&to=200  a run of them (the first 120 without either)
	//   &flagged                    only the flagged ones
	//   &size=160                   the glyph's size in px
	//   &compact                    the glyphs alone, to run an eye over hundreds
	//   &long                       the traditional glyph instead, after `longSlots`, of the
	//                               entries that have one
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { partKind, type Character } from '$lib/data';
	import { strokesOf } from '$lib/strokes';

	let { data } = $props();
	const guzi = $derived(data.guzi);

	const q = $derived(page.url.searchParams);
	const size = $derived(Number(q.get('size')) || 120);
	const long = $derived(q.has('long'));
	const chosen = $derived.by(() => {
		const z = q.get('z');
		const all = z
			? z
					.split(',')
					.map((r) => guzi.byRank.get(Number(r)))
					.filter((c) => c !== undefined)
			: guzi.characters.filter((c) => {
					const from = Number(q.get('from')) || 1;
					return c.rank >= from && c.rank <= (Number(q.get('to')) || from + 119);
				});
		return long ? all.filter((c) => c.traditional) : all;
	});

	// the glyph shown, its strokes per component, and the slots they were found by
	const glyphOf = (c: Character) => (long ? c.traditional! : c.char);
	const partStrokes = (c: Character) => (long ? c.strokesLong : c.strokes);
	const slotsOf = (c: Character) => (long ? c.ids?.longSlots : c.ids?.slots);
	// what the glyph has: the components of today's form, or in the long one those its IDS finds there
	const has = (c: Character, j: number) => (long ? !!c.ids?.longSlots?.[j] : c.components[j].form === 'heute');

	interface Sheet {
		c: Character;
		drawn: string[] | null;
		flags: string[];
	}

	let sheets = $state<Sheet[]>([]);
	$effect(() => {
		const cs = chosen;
		let live = true;
		const isLong = long;
		Promise.all(cs.map((c) => strokesOf(c.rank))).then((all) => {
			if (!live) return;
			sheets = cs.map((c, i) => {
				const drawn = (isLong ? all[i]?.long?.strokes : all[i]?.strokes) ?? null;
				const flags: string[] = [];
				if (!drawn) flags.push('keine Striche');
				c.components.forEach((comp, j) => {
					if (has(c, j) && !partStrokes(c)?.[j]?.length) flags.push(`ohne Striche: ${comp.char ?? comp.meaning}`);
				});
				return { c, drawn, flags };
			});
		});
		return () => (live = false);
	});

	const flaggedOnly = $derived(q.has('flagged'));
	const compact = $derived(q.has('compact'));
	const shown = $derived(flaggedOnly ? sheets.filter((s) => s.flags.length) : sheets);
	const PALETTE = ['#b3261e', '#1d5f7a', '#c08400', '#2e7d32', '#6a3d8f', '#00838f'];
	const colourOf = (c: Character, k: number) => {
		const j = partStrokes(c)?.findIndex((ks) => ks?.includes(k)) ?? -1;
		return j < 0 ? null : PALETTE[j % PALETTE.length];
	};
</script>

<svelte:head><title>Striche – Guzi</title></svelte:head>

<p class="summary">
	{shown.length} von {sheets.length} Zeichen
	{#if !flaggedOnly}· {sheets.filter((s) => s.flags.length).length} markiert{/if}
</p>

<div class={['sheet', compact && 'compact']} style:--size="{size}px">
	{#each shown as { c, drawn, flags } (c.rank)}
		<figure class:flagged={flags.length} title={compact ? [`Nr. ${c.rank}`, ...flags].join('\n') : undefined}>
			<div class="glyph">
				{#if drawn}
					<svg viewBox="0 0 1024 1024" aria-hidden="true">
						<g transform="scale(1, -1) translate(0, -900)">
							{#each drawn as d, k (k)}
								{@const colour = colourOf(c, k)}
								<path {d} class:loose={!colour} style:fill={colour}><title>Strich {k}</title></path>
							{/each}
						</g>
					</svg>
				{/if}
				{#if !compact}<span lang={long ? 'zh-Hant' : 'zh-Hans'}>{glyphOf(c)}</span>{/if}
			</div>
			{#if compact}
				<a class="nr" href="?z={c.rank}&size=200">{c.rank}</a>
			{:else}
				<figcaption>
					<a href={resolve('/zeichen/[id]', { id: String(c.rank) })}>Nr. {c.rank}</a>
					<ul>
						{#each c.components as comp, j (j)}
							<li class:off={!has(c, j)} style:--k={PALETTE[j % PALETTE.length]}>
								<b lang="zh-Hans">{comp.char ?? '∅'}</b>
								{#if long && c.ids?.longGlyphs?.[j] && c.ids.longGlyphs[j] !== comp.char}
									<b lang="zh-Hant">→ {c.ids.longGlyphs[j]}</b>
								{/if}
								<span>{partKind(comp).slice(0, 4)}</span>
								{#if comp.form !== 'heute'}<span>{comp.form}</span>{/if}
								<code>{slotsOf(c)?.[j]?.join(' ') ?? '–'}</code>
								<code>{partStrokes(c)?.[j]?.join(',') ?? ''}</code>
							</li>
						{/each}
					</ul>
					{#each flags as f (f)}<p class="flag">{f}</p>{/each}
				</figcaption>
			{/if}
		</figure>
	{/each}
</div>

<style>
	.summary {
		margin: 0 0 1rem;
		color: var(--muted);
	}
	.sheet {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--size) * 2 + 9rem), 1fr));
		gap: 0.75rem;
	}
	figure {
		display: flex;
		gap: 0.6rem;
		margin: 0;
		padding: 0.5rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
	}
	.compact {
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--size) + 1rem), 1fr));
		gap: 0.3rem;
	}
	.compact figure {
		flex-direction: column;
		align-items: center;
		gap: 0;
		padding: 0.25rem;
	}
	.nr {
		font-size: 0.65rem;
		color: var(--muted);
	}
	figure.flagged {
		border-color: var(--accent);
	}
	/* the strokes beside the glyph as the font sets it, to see whether they are one character */
	.glyph {
		display: flex;
		flex: none;
		align-self: start;
		font-family: var(--font-hanzi);
		font-size: var(--size);
		line-height: 1;
	}
	svg {
		width: 1em;
		height: 1em;
		outline: 1px dashed var(--line);
	}
	.glyph span {
		color: var(--muted);
	}
	path {
		fill: var(--ink);
	}
	path.loose {
		fill: color-mix(in srgb, var(--ink) 35%, transparent);
	}
	figcaption {
		min-width: 0;
		font-size: 0.75rem;
	}
	ul {
		margin: 0.25rem 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.3rem;
		align-items: baseline;
		border-left: 3px solid var(--k);
		padding-left: 0.3rem;
	}
	li.off {
		opacity: 0.55;
	}
	code {
		overflow-wrap: anywhere;
	}
	.flag {
		margin: 0.1rem 0 0;
		color: var(--accent);
	}
</style>
