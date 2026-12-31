<script lang="ts">
	/** `speak` for the voice that reads the word, `edit` for the pen of HanDeDict's edit page, `graph` for view G. */
	let { kind }: { kind: 'speak' | 'edit' | 'graph' } = $props();
</script>

<!-- an icon of one HanDeDict entry's tools, an em square: the toolbar and the text that explains it share them -->
<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
	{#if kind === 'speak'}
		<!-- a speaker and its sound, Lucide's volume-2 (ISC) -->
		<path
			d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"
		/><path d="M16 9a5 5 0 0 1 0 6" /><path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
	{:else if kind === 'edit'}
		<!-- a pen over a sheet, Lucide's square-pen (ISC) -->
		<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path
			d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"
		/>
	{:else}
		<!-- four nodes and the ties between them, Lucide's waypoints (ISC) -->
		<circle cx="12" cy="4.5" r="2.5" /><path d="m10.2 6.3-3.9 3.9" /><circle cx="4.5" cy="12" r="2.5" /><path
			d="M7 12h10"
		/><circle cx="19.5" cy="12" r="2.5" /><path d="m13.8 17.7 3.9-3.9" /><circle cx="12" cy="19.5" r="2.5" />
	{/if}
</svg>

<style>
	svg {
		vertical-align: -0.125em;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.25;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
