<script lang="ts">
	import { resolve } from '$app/paths';
	import { nodeOfGlyph, type Guzi } from '$lib/data';
	import { pinyinOf, readingsOf, type DictEntry, type DictMeta } from '$lib/dict';
	import DictTools from './DictTools.svelte';
	import Senses from './Senses.svelte';

	interface Props {
		guzi: Guzi;
		meta: DictMeta;
		entries: DictEntry[];
		/** Whether each entry offers its glyphs in view G, which view Z leaves to its own graph. */
		graphs?: boolean;
	}
	let { guzi, meta, entries, graphs = true }: Props = $props();

	const decimal = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	const rough = new Intl.NumberFormat('de-DE', { maximumSignificantDigits: 2 });
	// the Zipf value is the base-10 log of the count per billion words
	const perMillion = (zipf: number) => rough.format(10 ** (zipf - 3));

	// The glyphs of a word that Guder has, laid out in view G. Several are about how they hang
	// together, as when the word is typed there: their mentions stay out.
	function graphOf(word: string): string | null {
		const ranks = [...new Set([...word].flatMap((g) => nodeOfGlyph(guzi, g)?.rank ?? []))];
		if (!ranks.length) return null;
		const hush = ranks.length > 1 ? 'e' : '';
		return `${resolve('/graph')}?z=${ranks.map((r) => r + hush).join(',')}`;
	}
</script>

<!--
	HanDeDict's entries as view D lists them, an entry to a row: the parent sets them in a card. The
	word sits in a column of its own, as wide as the widest word, so the senses right of it start
	on one line down the list. The icons stand one over the other in a column at the right edge.
-->
<ol class="entries">
	{#each entries as [simp, pinyin, senses, id, zipf], i (i)}
		{@const readings = readingsOf(simp, pinyin)}
		<li>
			<div class="head">
				<!-- each glyph that is one of Guder's leads to its entry, its syllable set over it -->
				<span class="word" lang="zh-Hans"
					>{#each [...simp] as glyph, k (k)}{@const c = guzi.byGlyph.get(glyph)}<ruby
							>{#if c && c.char === glyph}<a
									href={resolve('/zeichen/[id]', { id: String(c.rank) })}
									data-etymography={c.rank}>{glyph}</a
								>{:else}{glyph}{/if}<rt lang="zh-Latn-pinyin" data-pinyin={readings?.[k] ?? ''}></rt></ruby
						>{/each}</span
				>
				<!-- the syllables in a line of their own only where they do not go one to a glyph -->
				{#if !readings}<span class="pinyin">{pinyinOf(pinyin)}</span>{/if}
				<!-- 0 where wordfreq does not know the word -->
				{#if zipf}<span class="zipf" title="Zipf-Wert nach wordfreq: etwa {perMillion(zipf)}-mal je Million Wörter"
						>{decimal.format(zipf)}</span
					>{/if}
			</div>
			<div class="body"><Senses {senses} numberOne /></div>
			<div class="tools"><DictTools {meta} {id} word={simp} graph={graphs ? graphOf(simp) : null} /></div>
		</li>
	{/each}
</ol>

<style>
	/* the word's column no wider than four glyphs: a longer word breaks over two lines */
	.entries {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: fit-content(11rem) minmax(0, 1fr) auto;
	}
	.entries > li {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
	}
	/* a tint of the ink under the entry the pointer is on, not the accent its glyphs light up in */
	.entries > li {
		transition: background 0.15s;
	}
	.entries > li:hover {
		background: color-mix(in srgb, var(--ink) 3%, var(--surface));
	}
	/* a hairline between the entries */
	.entries > li + li {
		border-top: 1px solid var(--line);
	}
	.head {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 0.8rem 1rem 0.7rem;
		text-align: center;
	}
	/* the first sense on the baseline of the syllables over the glyphs */
	/* a long compound breaks at a syllable, not out of its column into the icons */
	.body {
		padding: 0.72rem 0.75rem 0.8rem 1rem;
		font-size: var(--text-sm);
		hyphens: auto;
	}
	/* the syllables over the glyphs are half their size: the glyphs grow with them, so they spread apart no more often */
	.word {
		font-size: var(--text-2xl);
		line-height: 1.1;
		/* a word too long for the column breaks into lines of a length */
		text-wrap: balance;
	}
	.word rt {
		font-family: var(--font-ui);
		font-size: 0.5em;
		line-height: 1;
		color: var(--accent);
		/* a syllable wider than its glyph sits centred over it */
		ruby-align: center;
	}
	/* drawn from the attribute, not the text: a copied word is its glyphs alone, in every browser and paste target */
	.word rt::before {
		content: attr(data-pinyin);
	}
	.word a {
		color: var(--ink);
		text-decoration: none;
		border-radius: 4px;
	}
	/* a glyph that leads to its entry takes on the accent of its syllable, as the glyphs in Guder's text do */
	.word a:hover,
	.word a:focus-visible {
		color: var(--accent);
	}
	.pinyin {
		font-size: var(--text-base);
		color: var(--accent);
	}
	.zipf {
		margin-top: 0.1rem;
		font-size: var(--text-xs);
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	/* the first icon's ink centred on the pinyin, and as far from the right edge as the pinyin is from the top */
	.tools {
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 0.5rem calc(0.65rem + 0.5px) 0.7rem 0;
	}

	/* on a phone, no wider than three glyphs */
	@media (max-width: 40rem) {
		.entries {
			grid-template-columns: fit-content(6.5rem) minmax(0, 1fr) auto;
		}
		.head {
			padding: 0.7rem 0.7rem 0.6rem;
		}
		/* as large as three glyphs still fit the column */
		.word {
			font-size: 1.6rem;
		}
		.body {
			padding: 0.47rem 0.6rem 0.7rem 0.8rem;
		}
		/* the pinyin 0.1rem higher, and so the tools */
		.tools {
			padding-top: 0.4rem;
			padding-right: calc(0.55rem + 0.5px);
		}
	}
</style>
