<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { lookup, shortGloss } from '$lib/data';
	import { senseOf, wordOf } from '$lib/dict';
	import { FORMATS, SCHEMES, POST_MAX, authorName, filename, paint, type ExportOptions, type Sheet } from '$lib/export';

	let { data } = $props();
	const guzi = $derived(data.guzi);

	// which cards, in which order — handed over by the deck in `?z=`; `?t=` keeps the trail with
	// the settings its characters carry, so that going back shows the network exactly as it was
	// left. `?q=` named the hushed ones in an older link, and rides along for the graph to read.
	const ranks = $derived.by(() => {
		const ids = (page.url.searchParams.get('z') ?? '').split(',');
		return [...new Set(ids.flatMap((id) => lookup(guzi, id.trim())?.rank ?? []))];
	});
	const back = $derived.by(() => {
		const z = page.url.searchParams.get('t') || ranks.join(',');
		const q = page.url.searchParams.get('q');
		return `${resolve('/graph')}?z=${z}${q ? `&q=${q}` : ''}`;
	});

	let order = $state<number[]>([]);
	let left = $state<number[]>([]);
	const cards = $derived(order.filter((r) => !left.includes(r)).map((r) => guzi.byRank.get(r)!));

	const dark =
		document.documentElement.dataset.theme === 'dark' ||
		(!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);

	let o = $state<ExportOptions>({
		title: '',
		subtitle: '',
		showTitle: true,
		showSubtitle: true,
		scheme: dark ? 'night' : 'day',
		format: 'sheet',
		scale: 2,
		logo: true,
		ranks: true,
		credit: true
	});

	// the post holds no more than a few characters, and says so rather than squeezing them in
	const tooMany = $derived(o.format === 'post' && cards.length > POST_MAX);

	// The sheet starts out as the trail describes it: the first card's meaning gives the title, the
	// source the subtitle. Cards that spell a word in HanDeDict, 学生 say, take its first sense for
	// a title instead, once the dictionary has come. From there everything is the user's to change.
	const capital = (s: string) => s.charAt(0).toLocaleUpperCase('de') + s.slice(1);
	$effect(() => {
		const list = ranks;
		let stale = false;
		untrack(() => {
			order = list;
			left = [];
			const first = list.length ? guzi.byRank.get(list[0])! : null;
			const meaning = first && (shortGloss(first) ?? first.char);
			const guessed = (o.title = meaning ? capital(meaning) : '');
			// the author's Chinese name belongs in the credit, not in a subtitle
			o.subtitle = `Etymographien nach ${authorName(guzi)}`;
			if (list.length < 2) return;
			wordOf(list.map((r) => guzi.byRank.get(r)!.char).join('')).then((word) => {
				// a title typed in the meantime stays
				if (!word || stale || o.title !== guessed) return;
				o.title = capital(senseOf(word[2][0]).text.replace(/\s*;\s*/g, ', '));
			});
		});
		return () => (stale = true);
	});

	// --- Sorting by hand, as in the deck: grab a card by its grip, or move it with the arrow keys.
	let list = $state<HTMLElement>();
	let dragging = $state<number | null>(null);

	function shift(rank: number, by: number) {
		const next = [...order];
		const i = next.indexOf(rank);
		if (!next[i + by]) return;
		[next[i], next[i + by]] = [next[i + by], next[i]];
		order = next;
	}

	function grab(e: PointerEvent, rank: number) {
		if (e.button !== 0) return;
		e.preventDefault();
		dragging = rank;
		const middle = (el?: Element) => {
			const box = el?.getBoundingClientRect();
			return box && box.top + box.height / 2;
		};
		const move = (ev: PointerEvent) => {
			const i = order.indexOf(rank);
			const [above, below] = [middle(list!.children[i - 1]), middle(list!.children[i + 1])];
			if (above !== undefined && ev.clientY < above) shift(rank, -1);
			else if (below !== undefined && ev.clientY > below) shift(rank, 1);
		};
		const drop = () => {
			dragging = null;
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', drop);
			removeEventListener('pointercancel', drop);
		};
		addEventListener('pointermove', move);
		addEventListener('pointerup', drop);
		addEventListener('pointercancel', drop);
	}

	async function onGripKey(e: KeyboardEvent, rank: number) {
		if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
		e.preventDefault();
		shift(rank, e.key === 'ArrowUp' ? -1 : 1);
		// moving the card within the list costs the grip its focus
		await tick();
		(e.target as HTMLElement).focus();
	}

	const toggle = (rank: number) => (left = left.includes(rank) ? left.filter((r) => r !== rank) : [...left, rank]);

	// --- the picture itself: painted on a canvas, which is both the preview and the PNG
	let canvas = $state<HTMLCanvasElement>();
	let sheet = $state<Sheet | null>(null);
	let fonts = $state(false);
	$effect(() => {
		// the CJK faces come from the system, but measuring before they are ready would misplace
		// every line — so the first paint waits for them
		if (document.fonts) document.fonts.ready.then(() => (fonts = true));
		else fonts = true;
	});

	let png = $state<Blob | null>(null);
	let trouble = $state('');
	$effect(() => {
		const opts = { ...o };
		const chosen = cards;
		if (!canvas || !fonts || !chosen.length || tooMany) return;
		try {
			sheet = paint(canvas, guzi, chosen, opts);
			trouble = '';
		} catch (e) {
			trouble = e instanceof Error ? e.message : 'Das Bild konnte nicht gezeichnet werden.';
			return;
		}
		// The file is kept ready: iOS only opens the share sheet straight out of a tap, with no
		// waiting in between.
		png = null;
		const soon = setTimeout(() => canvas?.toBlob((b) => (png = b), 'image/png'), 200);
		return () => clearTimeout(soon);
	});

	const name = $derived(filename(o.title, cards));
	const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
	let working = $state(false);

	async function file() {
		const blob = png ?? (await new Promise<Blob | null>((res) => canvas?.toBlob(res, 'image/png')));
		if (!blob) throw new Error('Das Bild konnte nicht erzeugt werden.');
		return new File([blob], name, { type: 'image/png' });
	}

	function download(f: File) {
		const url = URL.createObjectURL(f);
		const a = document.createElement('a');
		a.href = url;
		a.download = f.name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
	}

	/** Hands the picture to the system — the share sheet on a phone, the download folder else. */
	async function save(sharing = true) {
		working = true;
		trouble = '';
		try {
			const f = await file();
			if (sharing && canShare && navigator.canShare({ files: [f] })) {
				try {
					await navigator.share({ files: [f], title: o.title.trim() });
					return;
				} catch (e) {
					// dismissing the share sheet is an answer, not a fault; anything else still downloads
					if (e instanceof DOMException && e.name === 'AbortError') return;
				}
			}
			download(f);
		} catch (e) {
			trouble = e instanceof Error ? e.message : 'Das Bild konnte nicht gespeichert werden.';
		} finally {
			working = false;
		}
	}

	const SCALES = [1, 2, 3];
	const SHEET = [
		{ key: 'logo', label: 'Guzi-Signet' },
		{ key: 'showTitle', label: 'Titel' },
		{ key: 'showSubtitle', label: 'Untertitel' },
		{ key: 'ranks', label: 'Häufigkeitsnummern' },
		{ key: 'credit', label: 'Guzi-Adresse' }
	] as const;
</script>

<svelte:head>
	<title>Schriftzeichen exportieren – Guzi</title>
</svelte:head>

<div class="head">
	<a class="back" href={back} data-sveltekit-noscroll>← Zurück zum Graphen</a>
	<h1>Schriftzeichen exportieren</h1>
</div>

{#if !ranks.length}
	<p class="empty">
		Keine Karten zum Exportieren. <a href={resolve('/graph')}>Zum Schriftzeichengraphen</a> – von dort führt der Weg mit offenen
		Karten wieder hierher.
	</p>
{:else}
	<div class="split">
		<div class="stage">
			{#if tooMany}
				<p class="empty">
					Ein Instagram-Bild fasst bis zu {POST_MAX} Zeichen. Unter „Karten“ {cards.length - POST_MAX} abwählen.
				</p>
			{:else if cards.length}
				<!-- the canvas is the image: what is shown here is what gets saved -->
				<canvas bind:this={canvas} style:aspect-ratio="{sheet?.width ?? 1} / {sheet?.height ?? 1}"></canvas>
			{:else}
				<p class="empty">Alle Karten abgewählt – unter „Karten“ wieder eine auswählen.</p>
			{/if}
		</div>

		<form class="panel" onsubmit={(e) => e.preventDefault()}>
			<div class="field">
				<label for="titel">Titel</label>
				<input
					id="titel"
					type="text"
					bind:value={o.title}
					disabled={!o.showTitle}
					placeholder="ohne Titel"
					autocomplete="off"
				/>
			</div>
			<div class="field">
				<label for="untertitel">Untertitel</label>
				<input
					id="untertitel"
					type="text"
					bind:value={o.subtitle}
					disabled={!o.showSubtitle}
					placeholder="ohne Untertitel"
					autocomplete="off"
				/>
			</div>

			<fieldset>
				<legend>Format</legend>
				<div class="chips">
					{#each FORMATS as f (f.id)}
						<label><input type="radio" bind:group={o.format} value={f.id} />{f.label}</label>
					{/each}
				</div>
				{#if o.format === 'post'}
					<p class="note">
						Ein Bild im Hochformat 4:5 mit bis zu {POST_MAX} Zeichen. Je mehr Zeichen, desto kleiner die Schrift.
					</p>
				{/if}
			</fieldset>

			<fieldset>
				<legend>Farben</legend>
				<div class="chips">
					{#each SCHEMES as s (s.id)}
						<label><input type="radio" bind:group={o.scheme} value={s.id} />{s.label}</label>
					{/each}
				</div>
				{#if o.scheme === 'print'}
					<p class="note">Ganz ohne Flächen und Farben – sparsam beim Drucken.</p>
				{/if}
			</fieldset>

			<!-- the post is Instagram's 1080 px wide, so there is no resolution to choose -->
			{#if o.format !== 'post'}
				<fieldset>
					<legend>Auflösung</legend>
					<div class="chips">
						{#each SCALES as s (s)}
							<label><input type="radio" bind:group={o.scale} value={s} />{s}×</label>
						{/each}
					</div>
					{#if sheet}
						<p class="note size">{sheet.pixels.width} × {sheet.pixels.height} px</p>
					{/if}
				</fieldset>
			{/if}

			<fieldset>
				<legend>Auf dem Blatt</legend>
				<ul class="switches">
					{#each SHEET as part (part.key)}
						<li><label><input type="checkbox" bind:checked={o[part.key]} />{part.label}</label></li>
					{/each}
				</ul>
			</fieldset>

			<fieldset>
				<legend>Karten <span>({cards.length} von {order.length})</span></legend>
				<ul class="picks" class:dragging={dragging !== null} bind:this={list}>
					{#each order as rank (rank)}
						{@const c = guzi.byRank.get(rank)!}
						<li class:out={left.includes(rank)} class:grabbed={dragging === rank} animate:flip={{ duration: 200 }}>
							<button
								type="button"
								class="grip"
								title="Ziehen zum Sortieren (oder ↑ ↓)"
								aria-label="{c.char} verschieben"
								onpointerdown={(e) => grab(e, rank)}
								onkeydown={(e) => onGripKey(e, rank)}
							>
								<svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true">
									{#each [2, 7, 12] as y (y)}
										<circle cx="1.5" cy={y} r="1.3" /><circle cx="6.5" cy={y} r="1.3" />
									{/each}
								</svg>
							</button>
							<label>
								<input type="checkbox" checked={!left.includes(rank)} onchange={() => toggle(rank)} />
								<span class="glyph" lang="zh-Hans">{c.char}</span>
								<span class="about">
									<span class="pinyin">{c.pinyin.join(', ')}</span>
									<span class="gloss">{shortGloss(c) ?? ''}</span>
								</span>
							</label>
						</li>
					{/each}
				</ul>
			</fieldset>

			<div class="actions">
				<button type="button" class="go" disabled={!cards.length || tooMany || working} onclick={() => save()}>
					{canShare ? 'Teilen' : 'PNG herunterladen'}
				</button>
				{#if canShare}
					<button type="button" class="go" disabled={!cards.length || tooMany || working} onclick={() => save(false)}>
						Herunterladen
					</button>
				{/if}
			</div>
			{#if trouble}
				<p class="trouble" role="alert">{trouble}</p>
			{/if}
		</form>
	</div>
{/if}

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.4rem 1.25rem;
		margin-bottom: 1rem;
	}
	.back {
		order: -1;
		flex-basis: 100%;
		font-size: 0.9rem;
		color: var(--muted);
		text-decoration: none;
	}
	.back:hover {
		color: var(--accent);
	}
	h1 {
		font-family: var(--font-prose);
		font-size: clamp(1.5rem, 1.1rem + 1.6vw, 2.1rem);
	}
	.size {
		font-variant-numeric: tabular-nums;
	}

	.empty {
		margin: 0;
		align-self: center;
		text-align: center;
		color: var(--muted);
	}

	.split {
		flex: 1 0 auto;
		display: grid;
		grid-template-columns: minmax(0, 1fr) clamp(19rem, 26%, 24rem);
		/* side by side, the two boxes end at the same height */
		align-items: stretch;
		gap: 1.25rem;
	}

	/* the sheet on a slightly recessed surface, scaled down to whatever room there is */
	.stage {
		display: grid;
		place-items: center;
		min-height: 20rem;
		padding: 1rem;
		background: color-mix(in srgb, var(--ink) 4%, transparent);
		border: 1px solid var(--line);
		border-radius: var(--radius);
	}
	canvas {
		display: block;
		width: auto;
		height: auto;
		max-width: 100%;
		/* a tall sheet stays whole rather than pushing the page past the screen */
		max-height: min(72vh, 60rem);
		border-radius: 6px;
		box-shadow: var(--shadow);
	}

	.panel {
		display: grid;
		align-content: start;
		gap: 0.9rem;
		padding: 1rem 1.1rem 1.1rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
	}
	.field {
		display: grid;
		gap: 0.25rem;
	}
	.field label,
	legend {
		font-size: 0.75rem;
		font-weight: 600;
		letter-spacing: 0.07em;
		text-transform: uppercase;
		color: var(--muted);
	}
	legend span {
		font-weight: 400;
		letter-spacing: 0;
		text-transform: none;
	}
	input[type='text'] {
		font: inherit;
		color: inherit;
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 0.4rem 0.6rem;
		width: 100%;
	}
	input[type='text']:disabled {
		opacity: 0.45;
	}
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-top: 0.35rem;
	}
	.chips label {
		cursor: pointer;
		padding: 0.25rem 0.7rem;
		font-size: 0.9rem;
		border: 1px solid var(--line);
		border-radius: 999px;
	}
	.chips label:hover {
		border-color: var(--accent);
	}
	.chips input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.chips label:has(input:checked) {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}
	.chips label:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.note {
		margin: 0.4rem 0 0;
		font-size: 0.8rem;
		color: var(--muted);
	}

	.switches,
	.picks {
		list-style: none;
		margin: 0.35rem 0 0;
		padding: 0;
	}
	.switches label,
	.picks label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		cursor: pointer;
	}
	.switches li {
		padding: 0.1rem 0;
		font-size: 0.95rem;
	}
	input[type='checkbox'] {
		accent-color: var(--accent);
		width: 1rem;
		height: 1rem;
		flex: none;
	}

	.picks {
		max-height: 17rem;
		overflow-y: auto;
	}
	.picks.dragging {
		user-select: none;
		cursor: grabbing;
	}
	.picks li {
		display: flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.15rem 0;
		border-top: 1px solid var(--line);
	}
	.picks li:first-child {
		border-top: 0;
	}
	.picks label {
		flex: 1;
		min-width: 0;
	}
	.picks .glyph {
		font-size: 1.5rem;
		line-height: 1.3;
	}
	.picks .about {
		min-width: 0;
		display: grid;
		font-size: 0.8rem;
		line-height: 1.35;
	}
	.picks .pinyin {
		color: var(--accent);
	}
	.picks .gloss {
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.picks li.out {
		opacity: 0.45;
	}
	.picks li.grabbed {
		background: var(--bg);
		border-radius: 6px;
	}

	/* the same grip as in the deck, so sorting works the same way in both places */
	.grip {
		flex: none;
		align-self: stretch;
		background: none;
		border: 0;
		padding: 0 0.4rem;
		cursor: grab;
		touch-action: none;
	}
	.grip svg {
		display: block;
		fill: var(--line);
	}
	.picks li:hover .grip svg,
	.grip:focus-visible svg,
	.picks li.grabbed .grip svg {
		fill: var(--muted);
	}
	.picks.dragging .grip {
		cursor: grabbing;
	}

	/* one way to keep the picture, and the other one quietly beneath it */
	.actions {
		display: grid;
		gap: 0.45rem;
		margin-top: 0.2rem;
	}
	.actions button {
		font: inherit;
		cursor: pointer;
		white-space: nowrap;
	}
	.go {
		background: var(--accent);
		color: var(--surface);
		border: 1px solid var(--accent);
		border-radius: 999px;
		padding: 0.45rem 1.1rem;
		font-weight: 600;
	}
	.go:hover:not(:disabled) {
		filter: brightness(1.08);
	}
	.actions button:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.trouble {
		margin: 0;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.trouble {
		color: var(--accent);
	}

	@media (max-width: 56rem) {
		.split {
			grid-template-columns: 1fr;
		}
		canvas {
			max-height: 60vh;
		}
	}
</style>
