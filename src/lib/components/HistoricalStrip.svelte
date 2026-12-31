<script lang="ts">
	import { base } from '$app/paths';
	import type { Book, Era, HistoricalForm, HistoricalForms, Script } from '$lib/data';

	interface EraLabel {
		key: Era;
		/** The era, short enough for one line over the glyph. */
		short: string;
		/** The era in full, for the tooltips and the lightbox. */
		name: string;
		/** A rough year, under the era. */
		year: string;
		/** The whole time span, for the tooltip and the lightbox. */
		span: string;
	}

	// oldest first: the columns of the strip
	const ERAS: EraLabel[] = [
		{ key: 'shang', short: 'Shāng', name: 'Shāng-Dynastie', year: '1200 v. u. Z.', span: 'ca. 1250–1046 v. u. Z.' },
		{
			key: 'zhou',
			short: 'Xī Zhōu',
			name: 'Westliche Zhōu (Xī Zhōu)',
			year: '1000 v. u. Z.',
			span: '1046–771 v. u. Z.'
		},
		{
			key: 'spring',
			short: 'Chūnqiū',
			name: 'Frühling und Herbst (Chūnqiū)',
			year: '600 v. u. Z.',
			span: '770–476 v. u. Z.'
		},
		{
			key: 'warring',
			short: 'Zhànguó',
			name: 'Streitende Reiche (Zhànguó)',
			year: '300 v. u. Z.',
			span: '475–221 v. u. Z.'
		},
		{ key: 'qin', short: 'Qín', name: 'Qín-Dynastie', year: '220 v. u. Z.', span: '221–206 v. u. Z.' },
		{ key: 'han', short: 'Hàn', name: 'Hàn-Dynastie', year: '100 v. u. Z.', span: '206 v. u. Z.–220 u. Z.' }
	];

	const SCRIPTS: Record<Script, string> = {
		oracle: 'Orakelknochenschrift',
		bronze: 'Bronzeinschrift',
		'chu-slip': 'Bambustext aus Chu',
		'chu-silk': 'Seidentext aus Chu',
		seal: 'Kleine Siegelschrift',
		'qin-slip': 'Bambustext aus Qin',
		clerical: 'Kanzleischrift',
		hanjian: 'Bambustext der Han'
	};

	const BOOKS: Record<Book, string> = { shuowen: 'Shuowen (um 100 u. Z.)' };

	const script = (form: HistoricalForm) => SCRIPTS[form.script] + (form.undated ? ', nicht datiert' : '');

	/**
	 * The script and its time: the era's span in the tooltip, name and span in the lightbox. A form
	 * copied from a book is of the era's script, not of the era, and says so, with the book's date.
	 */
	function dated(form: HistoricalForm, era: EraLabel, long: boolean) {
		if (form.book) return `${SCRIPTS[form.script]} der ${era.name} (${era.span}), überliefert im ${BOOKS[form.book]}`;
		return `${script(form)}, ${long ? `${era.name} (${era.span})` : era.span}`;
	}

	/** The headword and its traditional form. */
	let { glyphs, forms }: { glyphs: [string, string | null]; forms: Map<string, HistoricalForms> } = $props();

	// The long form's lineage runs through the first row into today's glyphs at its end. Where the
	// headword has forms of its own, as 后 beside 後 (two characters, merged in 1956), they run
	// through a second row that bends up into the simplified glyph. That row has only those: a
	// form the long form's row shows already, as its file (无's 無-seal.svg) or as another tracing
	// of it (体-seal.svg), would stand there twice.
	const rows = $derived.by(() => {
		const [simp, trad] = glyphs;
		const simpSet = forms.get(simp);
		if (!trad) return [{ glyph: simp, set: simpSet ?? {} }];
		const tradSet = forms.get(trad) ?? {};
		// a long form with none of its own leaves the first row to the headword's (两, of 兩 none)
		if (!Object.keys(tradSet).length) return [{ glyph: simp, set: simpSet ?? {} }];
		const files = new Set(Object.values(tradSet).flatMap((fs) => fs.map((f) => f.file)));
		const own: HistoricalForms = {};
		for (const [era, fs] of Object.entries(simpSet ?? {}) as [Era, HistoricalForm[]][]) {
			const mine = fs.filter((f) => !files.has(f.file) && !(f.same && files.has(f.same)));
			if (mine.length) own[era] = mine;
		}
		return Object.keys(own).length
			? [
					{ glyph: trad, set: tradSet },
					{ glyph: simp, set: own }
				]
			: [{ glyph: trad, set: tradSet }];
	});

	// the tooltips over today's glyphs
	const REGULAR = 'Regelschrift, seit dem Ende der Hàn-Dynastie';
	const SIMPLIFIED =
		'Kurzzeichen, heute die amtliche Form in der Volksrepublik China, festgelegt durch die ' +
		'Schriftreformen ab 1955. ' +
		'Viele davon waren schon vorher als Volksformen oder Kurzformen der Grasschrift in Gebrauch.';

	const today = $derived(
		glyphs[1]
			? [
					{ glyph: glyphs[1], lang: 'zh-Hant', label: 'Langzeichen', year: '200 u. Z.', tip: REGULAR },
					{ glyph: glyphs[0], lang: 'zh-Hans', label: 'Vereinfacht', tip: SIMPLIFIED }
				]
			: [{ glyph: glyphs[0], lang: 'zh-Hans', label: 'Heute', year: '200 u. Z.', tip: REGULAR }]
	);

	// one column per era any row has, so that the rows line up, then today's glyphs
	const columns = $derived(ERAS.filter((e) => rows.some((r) => r.set[e.key]?.length)));
	const last = $derived(columns.length + today.length);
	/**
	 * The arrows from each form to the next, on the row of the boxes: the first row's on to today's
	 * glyphs, the second's into the bend up to the simplified one, where the bend draws the tip.
	 */
	const steps = $derived(
		rows.flatMap((row, r) => {
			const cells = columns.flatMap((e, c) => (row.set[e.key]?.length ? [c + 1] : []));
			if (r === 0) for (let c = columns.length + 1; c <= last; c++) cells.push(c);
			else cells.push(last);
			return cells.slice(1).map((to, i) => ({ row: 2 * r + 2, from: cells[i], to, tip: r === 0 || to < last }));
		})
	);

	const src = (form: HistoricalForm) => `${base}/historical/${encodeURIComponent(form.file)}`;
	const commons = (form: HistoricalForm) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(form.file)}`;

	/** The forms of one era of one glyph, the first in the strip, all of them here one by one. */
	let lightbox = $state<{ forms: HistoricalForm[]; at: number; era: EraLabel; glyph: string } | null>(null);
	const shown = $derived(lightbox ? lightbox.forms[lightbox.at] : null);

	function step(by: number) {
		if (lightbox) lightbox.at = (lightbox.at + by + lightbox.forms.length) % lightbox.forms.length;
	}

	// Caught before view Z and the layout hear it, whose arrows and letters would leave the page
	// behind the open lightbox.
	function onKey(e: KeyboardEvent) {
		if (!lightbox || e.key === 'Tab') return;
		e.stopPropagation();
		if (e.key === 'Escape') lightbox = null;
		else if (e.key === 'ArrowLeft') step(-1);
		else if (e.key === 'ArrowRight') step(1);
		else return;
		e.preventDefault();
	}
</script>

<svelte:window onkeydowncapture={onKey} />

{#if columns.length > 0}
	<section class="historical-strip" aria-label="Historische Schriftformen" style:--columns={last}>
		{#each steps as s (`${s.row}-${s.from}`)}
			<div class="step" class:tip={s.tip} style:grid-area="{s.row} / {s.from} / {s.row + 1} / {s.to}"></div>
		{/each}
		{#if rows.length > 1}
			<div class="join" style:grid-area="3 / {last} / 5 / {last + 1}"></div>
		{/if}
		{#each rows as row, r (row.glyph)}
			{#each columns as era, c (era.key)}
				{@const fs = row.set[era.key] ?? []}
				{#if fs.length}
					<figure style:grid-area="{2 * r + 1} / {c + 1} / span 2" class:later={r > 0}>
						<figcaption title="{era.name}, {era.span}"><span class="era">{era.short}</span>{era.year}</figcaption>
						<button
							type="button"
							class="box glyph-btn"
							title="{dated(fs[0], era, false)}: {row.glyph}{fs.length > 1 ? ` (${fs.length} Formen)` : ''}"
							onclick={() => (lightbox = { forms: fs, at: 0, era, glyph: row.glyph })}
						>
							<img src={src(fs[0])} alt="{script(fs[0])}: {row.glyph}" loading="lazy" decoding="async" />
							{#if fs.length > 1}<span class="more" aria-hidden="true">{fs.length}</span>{/if}
						</button>
					</figure>
				{/if}
			{/each}
		{/each}
		{#each today as t, k (t.glyph)}
			<figure style:grid-area="1 / {columns.length + 1 + k} / span 2">
				<!-- without a year, a blank line keeps the label on the row of the eras -->
				<figcaption title={t.tip}><span class="era">{t.label}</span>{t.year ?? '\u00a0'}</figcaption>
				<span class="box modern-glyph" lang={t.lang} title="Regelschrift">{t.glyph}</span>
			</figure>
		{/each}
	</section>
{/if}

{#if lightbox && shown}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div
		class="backdrop"
		role="dialog"
		aria-modal="true"
		aria-label="{lightbox.era.name}: {lightbox.glyph}"
		tabindex="-1"
		onclick={() => (lightbox = null)}
	>
		<button type="button" class="lightbox-close" aria-label="Schließen (Esc)" onclick={() => (lightbox = null)}>
			<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
		</button>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="lightbox" onclick={(e) => e.stopPropagation()}>
			{#if lightbox.forms.length > 1}
				<button type="button" class="page" aria-label="Vorige Form" onclick={() => step(-1)}>‹</button>
			{/if}
			<figure class="sheet">
				<img src={src(shown)} alt="{script(shown)}: {lightbox.glyph}" class="lightbox-img" />
				<figcaption>
					{#if lightbox.forms.length > 1}{lightbox.at + 1} von {lightbox.forms.length}<br />{/if}
					{dated(shown, lightbox.era, true)}: {lightbox.glyph}<br />
					<a href={commons(shown)} target="_blank" rel="noopener">{shown.file}</a>
					auf Wikimedia Commons, {shown.licence}{#if shown.artist}, {shown.artist}{/if}
				</figcaption>
			</figure>
			{#if lightbox.forms.length > 1}
				<button type="button" class="page" aria-label="Nächste Form" onclick={() => step(1)}>›</button>
			{/if}
		</div>
	</div>
{/if}

<style>
	.historical-strip {
		/* every cell as large as the width allows, up to a cap, all on one line */
		container-type: inline-size;
		--gap: clamp(0.4rem, 2vw, 1.2rem);
		/* used inside the strip, so that 100cqi is the strip's width: the width of a column */
		--cell: min(5rem, (100cqi - (var(--columns) - 1) * var(--gap)) / var(--columns));
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(0, 5rem));
		justify-content: center;
		--row-gap: 0rem;
		/* mixed into the ground, not see-through, so the line does not show through the tip over it */
		--link: color-mix(in srgb, var(--muted) 55%, var(--surface));
		gap: var(--row-gap) var(--gap);
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 1rem 1.6rem;
	}

	/* era, glyph and year on the rows of the strip, so they line up across the columns */
	.historical-strip figure {
		display: grid;
		grid-template-rows: subgrid;
		justify-items: center;
		align-items: end;
		margin: 0;
		min-width: 0;
	}
	figure.later {
		margin-top: 0.9rem;
	}
	/* above the lines, which the boxes hide */
	.historical-strip figure {
		z-index: 1;
	}

	/* A step of a lineage: from the centre of a form, hidden by its box, to the edge of the next. */
	.step {
		position: relative;
		align-self: center;
		height: 1px;
		margin-left: calc(var(--cell) / 2);
		margin-right: calc(-1 * var(--gap));
		background: var(--link);
	}
	.step.tip::after,
	.join::after {
		content: '';
		position: absolute;
		border: 4px solid transparent;
	}
	.step.tip::after {
		right: 0;
		top: 50%;
		transform: translateY(-50%);
		border-right: 0;
		border-left: 6px solid var(--link);
	}
	/* The bend: from under the simplified glyph down to the second row, and left to its line. */
	.join {
		position: relative;
		justify-self: start;
		width: calc(var(--cell) / 2 + 0.5px);
		margin-top: calc(-1 * var(--row-gap));
		margin-bottom: calc(var(--cell) / 2 - 0.5px);
		border-right: 1px solid var(--link);
		border-bottom: 1px solid var(--link);
	}
	/* the tip, up into the simplified glyph */
	.join::after {
		top: 0;
		right: -4.5px;
		border-top: 0;
		border-bottom: 6px solid var(--link);
	}

	.box {
		box-sizing: border-box;
		display: grid;
		place-items: center;
		width: var(--cell);
		height: var(--cell);
		overflow: hidden;
		background: color-mix(in srgb, var(--ink) 3%, var(--surface));
		border: 1px solid var(--line);
		border-radius: 8px;
	}

	.glyph-btn {
		padding: 8%;
		font: inherit;
		cursor: pointer;
		transition:
			border-color 0.15s,
			background 0.15s,
			box-shadow 0.15s;
	}
	.glyph-btn:hover {
		border-color: var(--accent);
		background: var(--accent-soft);
		box-shadow: 0 1px 4px color-mix(in srgb, var(--accent) 20%, transparent);
	}

	.glyph-btn {
		position: relative;
	}
	/* how many forms the lightbox has for this era */
	.more {
		position: absolute;
		right: 3px;
		bottom: 2px;
		font-size: var(--text-xs);
		line-height: 1;
		color: var(--muted);
	}

	.glyph-btn img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	.modern-glyph {
		font-size: calc(var(--cell) * 0.62);
		line-height: 1;
		color: var(--ink);
	}

	/* the era, and the year right under it */
	.historical-strip figcaption {
		align-self: end;
		margin-bottom: 0.3rem;
		font-size: var(--text-xs);
		line-height: 1.2;
		color: var(--muted);
		text-align: center;
	}
	.era {
		display: block;
		color: var(--ink);
	}

	/* ── lightbox ──────────────────────────────────────────── */
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 100;
		display: grid;
		place-items: center;
		background: rgba(0, 0, 0, 0.7);
		padding: 2rem;
		animation: fade-in 0.15s ease-out;
	}

	/* within the screen, arrows and all: the sheet gives way, not the arrows */
	.lightbox {
		display: flex;
		align-items: center;
		gap: 1rem;
		max-width: 100%;
		cursor: default;
	}
	.page {
		flex: none;
		width: 2.5rem;
		height: 2.5rem;
		font-size: 1.6rem;
		line-height: 1;
		color: #fff;
		background: rgba(0, 0, 0, 0.5);
		border: none;
		border-radius: 999px;
		cursor: pointer;
	}
	.page:hover {
		background: rgba(0, 0, 0, 0.8);
	}

	/* the form and its caption on a sheet of the page's surface, as in the strip, so they stand off the backdrop */
	.sheet {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.8rem;
		min-width: 0;
		margin: 0;
		padding: clamp(1rem, 4vw, 2rem);
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45);
	}
	.lightbox-img {
		display: block;
		max-width: min(60vw, 28rem, 100%);
		max-height: 55vh;
		object-fit: contain;
	}

	.lightbox figcaption {
		color: var(--muted);
		font-size: var(--text-sm);
		white-space: normal;
		overflow-wrap: anywhere;
		text-align: center;
		max-width: min(60vw, 28rem);
	}
	.lightbox figcaption a {
		color: var(--ink);
	}

	.lightbox-close {
		position: absolute;
		top: 1rem;
		right: 1rem;
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		padding: 0.4rem;
		background: rgba(0, 0, 0, 0.5);
		border: none;
		border-radius: 999px;
		color: #fff;
		cursor: pointer;
		transition: background 0.15s;
	}
	.lightbox-close:hover {
		background: rgba(0, 0, 0, 0.8);
	}
	.lightbox-close svg {
		width: 100%;
		height: 100%;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}

	@keyframes fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	/* Black strokes read as white on the dark surface, by the system's choice or the toggle's. The
	   grey ones are view Z's faded strokes in the light theme: inverted, they turn cold, and turning
	   the hue back brings them near the dark theme's (scripts/svgmin.ts). */
	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .glyph-btn img,
		:global(:root:not([data-theme='light'])) .lightbox-img {
			filter: invert(1) hue-rotate(180deg);
		}
	}
	:global(:root[data-theme='dark']) .glyph-btn img,
	:global(:root[data-theme='dark']) .lightbox-img {
		filter: invert(1) hue-rotate(180deg);
	}

	@media (max-width: 34rem) {
		.historical-strip {
			padding: 0.8rem 1rem;
		}
		.backdrop {
			padding: 1rem;
		}
		.lightbox {
			gap: 0.5rem;
		}
	}
</style>
