<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Character, Guzi } from '$lib/data';
	import { digestOf, type Digest, type DictMeta } from '$lib/dict';
	import DictCredit from './DictCredit.svelte';
	import DictEntries from './DictEntries.svelte';
	import DictHelp from './DictHelp.svelte';

	interface Props {
		guzi: Guzi;
		c: Character;
	}
	let { guzi, c }: Props = $props();

	// in once its file is, the first time any entry asks for it
	let found = $state.raw<{ meta: DictMeta; digest: Digest } | null>(null);
	$effect(() => {
		let live = true;
		const rank = c.rank;
		digestOf(rank).then((d) => {
			if (live) found = d;
		});
		return () => {
			live = false;
			found = null;
		};
	});

	const lookUp = (q: string) => `${resolve('/dict')}?${new URLSearchParams({ q })}`;
</script>

{#if found?.digest.words.length}
	{@const { meta, digest } = found}
	<section class="dict" aria-labelledby="woerter">
		<!-- the most frequent ten where there are more, and then the link to all of them below -->
		<h2 id="woerter">
			{#if digest.count > digest.words.length}{digest.words.length} häufigste{:else}Häufigste{/if}
			Wörterbucheinträge
		</h2>
		<!-- the sources and what the icons do -->
		<div class="credit">
			<p><DictCredit /></p>
			<DictHelp />
		</div>
		<!-- the list as view D has it, from edge to edge of the card -->
		<div class="entries"><DictEntries {guzi} {meta} entries={digest.words} /></div>
		{#if digest.count > digest.words.length}
			<a class="all" href={lookUp(c.char)}>Alle {digest.count} Wörter mit <span lang="zh-Hans">{c.char}</span> →</a>
		{/if}
	</section>
{/if}

<style>
	/* a card of its own, as the list of mentions under the graph */
	.dict {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 1rem 1.6rem 1.1rem;
		box-shadow: var(--shadow);
		/* the last entry's tint, where it reaches the bottom, within the corners */
		overflow: clip;
	}
	h2 {
		font-size: var(--text-sm);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
		/* the entries under them bring their own padding */
		margin: 0;
	}

	/*
	 * The rows' own padding in place of the card's, so their hairlines reach its edges. The line
	 * between word and senses ends on a hairline at the top, and at the foot on another or on the
	 * card's edge, as in view D.
	 */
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
	/* in a band of its own between the hairline and the card's edge, in place of its padding */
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
	/* in the muted small type of the footer */
	.credit {
		margin: 0.3rem 0 0;
		font-size: var(--text-sm);
		color: var(--muted);
	}
	.credit p {
		margin: 0;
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
</style>
