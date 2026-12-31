<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} – Guzi</title>
</svelte:head>

<section>
	<p class="glyph" lang="zh-Hans" aria-hidden="true">无</p>
	<h1>{page.status === 404 ? 'Nicht gefunden' : 'Etwas ist schiefgegangen'}</h1>
	<p>{page.error?.message}</p>
	<p><a href={resolve('/')}>Zur Zeichenliste</a></p>
</section>

<style>
	section {
		text-align: center;
		padding: 3rem 0;
	}
	.glyph {
		font-size: 6rem;
		line-height: 1;
		margin: 0 0 1rem;
		color: var(--muted);
	}
	h1 {
		font-family: var(--font-prose);
	}
</style>
