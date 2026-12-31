<script lang="ts">
	/** `done` swaps the arrow for a tick, once the link is in the clipboard. */
	let { done = false }: { done?: boolean } = $props();
</script>

<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true">
	{#if done}
		<path d="m3 8.6 3.2 3.2L13 4.6" />
	{:else}
		<!-- the export's arrow turned round: out of the tray rather than into it -->
		<path d="M8 9.6V1.8m0 0L5.2 4.6M8 1.8l2.8 2.8M2.4 8.4v4.4a1.6 1.6 0 0 0 1.6 1.6h8a1.6 1.6 0 0 0 1.6-1.6V8.4" />
	{/if}
</svg>

<style>
	svg {
		vertical-align: -0.125em;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
