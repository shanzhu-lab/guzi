<script lang="ts">
	import { editUrl, type DictMeta } from '$lib/dict';
	import { listenForVoices, speak, speech } from '$lib/speech.svelte';
	import DictIcon from './DictIcon.svelte';

	interface Props {
		meta: DictMeta;
		/** The HanDeDict entry's id. */
		id: string;
		/** The word in its simplified glyphs, for the voice to read. */
		word: string;
		/** Where view G lays out the word's glyphs, if it is to be offered. */
		graph?: string | null;
	}
	let { meta, id, word, graph = null }: Props = $props();

	$effect(listenForVoices);
</script>

<!-- the icons of one HanDeDict entry: the parent lines them up and spaces them -->
{#if speech.voice}<button type="button" class="speak" title="Anhören" aria-label="Anhören" onclick={() => speak(word)}
		><DictIcon kind="speak" /></button
	>{/if}<a
	class="pen"
	href={editUrl(meta, id)}
	rel="external"
	title="In HanDeDict bearbeiten"
	aria-label="In HanDeDict bearbeiten"><DictIcon kind="edit" /></a
>
{#if graph}<a class="graph" href={graph} title="Im Graphen ansehen" aria-label="Im Graphen ansehen"
		><DictIcon kind="graph" /></a
	>{/if}

<style>
	/* a square around the icon, and on hover in the accent, as the marks in the entry's card are */
	a,
	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		font-size: 1.2rem;
		/* fainter than the muted grey, as they are not to be read */
		color: color-mix(in srgb, var(--muted) 55%, var(--surface));
		text-decoration: none;
		background: none;
		border: 1px solid transparent;
		border-radius: 6px;
		cursor: pointer;
	}
	/* the pen's ink sits half a pixel up and left of the middle of its square */
	.pen :global(svg) {
		translate: 0.5px 0.5px;
	}
	a:hover,
	a:focus-visible,
	button:hover,
	button:focus-visible {
		color: var(--accent);
	}
</style>
