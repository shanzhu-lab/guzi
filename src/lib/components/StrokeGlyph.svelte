<script lang="ts">
	import { partKind, partOrder, type Character } from '$lib/data';
	import { strokesOf, type Strokes } from '$lib/strokes';

	/**
	 * A character's glyph of today stroke by stroke, each of Guder's parts in its kind's colour, as
	 * view Z draws it, but still: no part to point at. Set in the font till the outlines are in, or
	 * where Make Me a Hanzi lacks it. A square of the em, as the font's glyph is. Given `parts`, the
	 * indices of some of its components, only those are coloured and the rest is ink.
	 */
	let { entry, parts: only }: { entry: Character; parts?: number[] } = $props();

	let outlines = $state<Strokes | null>(null);
	$effect(() => {
		let live = true;
		strokesOf(entry.rank).then((s) => {
			if (live) outlines = s;
		});
		return () => (live = false);
	});
	const drawn = $derived(outlines?.char === entry.char ? outlines.strokes : null);

	// later parts are drawn over earlier ones, as in view Z, where two share a stroke (生's 丨)
	const parts = $derived(
		(only ?? partOrder(entry)).map((i) => ({ kind: partKind(entry.components[i]), strokes: entry.strokes?.[i] ?? [] }))
	);
	const loose = $derived.by(() => {
		const taken = new Set(parts.flatMap((p) => p.strokes));
		return drawn ? drawn.map((_, k) => k).filter((k) => !taken.has(k)) : [];
	});
</script>

<span class="glyph" lang="zh-Hans">
	{#if drawn}
		<!-- Make Me a Hanzi's square of 1024, y up from the baseline, 900 at the top -->
		<svg viewBox="0 0 1024 1024" aria-hidden="true">
			<g transform="scale(1, -1) translate(0, -900)">
				{#each loose as k (k)}<path d={drawn[k]} />{/each}
				{#each parts as p, n (n)}
					{#if p.strokes.length}
						<g class={['part', p.kind]}>
							{#each p.strokes as k (k)}<path d={drawn[k]} />{/each}
						</g>
					{/if}
				{/each}
			</g>
		</svg>
		<span class="visually-hidden">{entry.char}</span>
	{:else}
		{entry.char}
	{/if}
</span>

<style>
	.glyph {
		display: inline-block;
		width: 1em;
		height: 1em;
		line-height: 1;
		/* the square where the font's glyph sits: 124 of the 1024 under the baseline. Not `top`,
		   which in Safari is the top of the line with the ruby's pinyin, and sets it over that */
		vertical-align: -0.121em;
	}
	svg {
		display: block;
		width: 1em;
		height: 1em;
		fill: var(--ink);
	}
	.part {
		fill: var(--accent);
	}
	.part.phonetikum {
		fill: var(--phon);
	}
	.part.beides {
		fill: var(--both);
	}
	.part.komponente {
		fill: var(--comp);
	}
</style>
