<script lang="ts">
	import { resolve } from '$app/paths';
	import { shortGloss, type Character } from '$lib/data';

	let { c }: { c: Character } = $props();
</script>

<a class="tile" href={resolve('/zeichen/[id]', { id: String(c.rank) })}>
	<span class="rank">{c.rank}</span>
	<span class="char" lang="zh-Hans">{c.char}</span>
	<span class="pinyin">{c.pinyin.slice(0, 2).join(' · ')}</span>
	<span class="gloss">{shortGloss(c) ?? ''}</span>
</a>

<style>
	.tile {
		position: relative;
		display: grid;
		grid-template-rows: auto auto 1fr;
		justify-items: center;
		gap: 0.1rem;
		height: 9.25rem;
		padding: 0.9rem 0.6rem 0.6rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		color: var(--ink);
		text-decoration: none;
		text-align: center;
		/* No `content-visibility: auto` here, tempting as it is for thousands of tiles: Safari
		   takes some 17 s instead of 0.3 s to bring the whole grid back after a search. */
	}
	/* the border alone marks the tile, at once: no lift, no shadow, nothing to wait for */
	.tile:hover,
	.tile:focus-visible {
		border-color: var(--accent);
	}
	.rank {
		position: absolute;
		top: 0.35rem;
		left: 0.55rem;
		font-size: 0.7rem;
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.char {
		font-size: 2.4rem;
		line-height: 1.2;
	}
	.pinyin {
		font-size: 0.9rem;
		color: var(--accent);
	}
	.gloss {
		font-size: 0.78rem;
		line-height: 1.3;
		color: var(--muted);
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		align-self: start;
		/* a word longer than a narrow tile is wide breaks, and does not run out of the tile */
		max-width: 100%;
		hyphens: auto;
		overflow-wrap: anywhere;
	}
	/* three to a row on a phone: every bit of width goes to the text */
	@media (max-width: 30rem) {
		.tile {
			padding-inline: 0.3rem;
		}
	}
</style>
