<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Character, Guzi } from '$lib/data';
	import { segment } from '$lib/prose';

	interface Props {
		guzi: Guzi;
		entry: Character;
		/** Where the characters of the text lead — to their entries, unless the page has other plans. */
		href?: (c: Character) => string;
	}
	let { guzi, entry, href }: Props = $props();

	const segments = $derived(segment(guzi, entry));
	const to = (c: Character) => href?.(c) ?? resolve('/zeichen/[id]', { id: String(c.rank) });
</script>

<!-- segments are rendered back to back: any whitespace between them would alter Guder's text -->
<p class="prose">
	{#each segments as s, i (i)}{#if s.kind === 'text'}{s.text}{:else if s.kind === 'pinyin'}<span class="pinyin"
				>{s.text}</span
			>{:else if s.kind === 'ref'}{#if s.target}<a
					class="ref"
					href={to(s.target)}
					data-rank={s.target.rank}
					data-etymography={s.target.rank}>{s.text}</a
				>{:else}<span class="ref missing" title="Nicht unter den {guzi.meta.count} Zeichen dieser Liste">{s.text}</span
				>{/if}{:else if s.target}<a
				class="glyph"
				lang="zh"
				href={to(s.target)}
				data-rank={s.target.rank}
				data-etymography={s.target.rank}>{s.text}</a
			>{:else}<span class="glyph" lang="zh">{s.text}</span>{/if}{/each}
</p>

<style>
	.prose {
		font-family: var(--font-prose);
		/* the page may set the prose smaller where room is short */
		font-size: var(--prose-size, var(--text-lg));
		line-height: var(--prose-leading, 1.75);
		margin: 0;
		hyphens: auto;
		overflow-wrap: break-word;
	}
	.pinyin {
		color: var(--accent);
		font-style: italic;
		white-space: nowrap;
	}
	.glyph {
		font-size: 1.15em;
		line-height: 1;
	}
	a.glyph {
		color: inherit;
		text-decoration: underline dotted var(--accent);
		text-decoration-thickness: 1.5px;
		text-underline-offset: 0.28em;
	}
	a.glyph:hover {
		color: var(--accent);
		text-decoration-style: solid;
	}
	.ref {
		font-family: var(--font-ui);
		font-size: 0.8em;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		padding: 0.05em 0.4em;
		border-radius: 999px;
	}
	a.ref {
		background: var(--accent-soft);
		text-decoration: none;
	}
	a.ref:hover {
		background: var(--accent);
		color: var(--surface);
	}
	.ref.missing {
		color: var(--muted);
		border: 1px dashed var(--line);
	}
</style>
