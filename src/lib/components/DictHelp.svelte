<script lang="ts">
	import { listenForVoices, speech } from '$lib/speech.svelte';
	import DictIcon from './DictIcon.svelte';

	$effect(listenForVoices);
</script>

<!-- what the glyphs and icons of an entry do, for a page that shows entries under it, folded away until asked for -->
<details class="help">
	<!-- a question mark in a ring, Lucide's circle-help (ISC), drawn as the icons it explains -->
	<summary
		><svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"
			><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg
		> Hilfe</summary
	>
	<!-- each line led by its icon, a glyph standing in for the glyphs that are links -->
	<ul>
		<li><span class="mark" lang="zh-Hans">字</span> Ein Schriftzeichen öffnet per Klick seinen Eintrag</li>
		<!-- the card of Guder's text is the mouse's alone, so a touch screen leaves it out -->
		<!-- a pointer, Lucide's mouse-pointer-2 (ISC) -->
		<li class="hover">
			<span class="mark"
				><svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"
					><path
						d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"
					/></svg
				></span
			> Unter dem Mauszeiger zeigt ein Schriftzeichen die Erklärung von Prof.&nbsp;Dr.&nbsp;Guder
		</li>
		{#if speech.voice}
			<li><span class="mark"><DictIcon kind="speak" /></span> Liest ein Wort mit der Sprachausgabe Ihres Geräts vor</li>
		{/if}
		<li><span class="mark"><DictIcon kind="edit" /></span> Bearbeitet einen Eintrag in HanDeDict</li>
		<li><span class="mark"><DictIcon kind="graph" /></span> Zeigt die Zeichen eines Wortes im Graphen</li>
	</ul>
</details>

<style>
	/* in the muted type of the credit over it, at the size its parent sets it in */
	.help {
		color: var(--muted);
	}
	/* the question mark in place of the triangle */
	/* in the red of a link, and underlined as one under the pointer */
	summary {
		width: fit-content;
		cursor: pointer;
		list-style: none;
		color: var(--accent);
		text-underline-offset: 0.2em;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary:hover,
	summary:focus-visible {
		text-decoration: underline;
	}
	summary svg,
	.mark svg {
		vertical-align: -0.125em;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.25;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	/* a line to each, its mark leading the text, hung from the question mark on a rule down from it */
	ul {
		list-style: none;
		margin: 0.2rem 0 0 0.5em;
		padding: 0.1rem 0 0.1rem 0.75em;
		border-left: 1px solid var(--line);
	}
	li + li {
		margin-top: 0.15rem;
	}
	.mark {
		margin-right: 0.25em;
		color: var(--ink);
	}
	@media not (hover: hover) {
		.hover {
			display: none;
		}
	}
</style>
