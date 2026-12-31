<script lang="ts">
	import { senseOf } from '$lib/dict';

	interface Props {
		/** The senses of one HanDeDict entry, as the file has them. */
		senses: string[];
		/** Whether the examples go with them, which view Z leaves out for room. */
		examples?: boolean;
		/** Whether a lone sense is numbered too, as view D has it. */
		numberOne?: boolean;
	}
	let { senses, examples = true, numberOne = false }: Props = $props();

	const parsed = $derived(senses.map(senseOf));
</script>

<!-- numbered only where there is more than one, unless asked to number one -->
<ol class={['senses', (numberOne || parsed.length > 1) && 'numbered']}>
	{#each parsed as s, i (i)}
		<li>
			{s.text}{#if s.tag}<span class="tag">{s.tag}</span>{/if}
			{#if examples && s.examples.length}
				<ul class="examples">
					{#each s.examples as x, k (k)}
						<li><span lang="zh-Hans">{x.zh}</span> {x.de}</li>
					{/each}
				</ul>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.senses {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.senses.numbered {
		padding-left: 1.4em;
		list-style: decimal;
	}
	.senses > li + li {
		margin-top: 0.15rem;
	}
	.senses > li::marker {
		color: var(--muted);
		font-size: 0.85em;
		font-variant-numeric: tabular-nums;
	}
	/* the word class and field, as HanDeDict abbreviates them: „S“, „V“, „Adj“, „S, Chem“ */
	.tag {
		margin-left: 0.35em;
		color: var(--muted);
		font-size: 0.8em;
	}
	.examples {
		list-style: none;
		margin: 0.15rem 0 0.3rem;
		padding: 0;
		color: var(--muted);
		font-size: 0.9em;
	}
	.examples [lang] {
		color: var(--ink);
		margin-right: 0.3em;
	}
</style>
