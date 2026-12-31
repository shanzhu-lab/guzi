<script lang="ts" module>
	import type { EdgeKind } from '$lib/graph';

	// the kinds of tie as the legend names them, in the order the component pills of
	// src/routes/zeichen/[id] take: the long form ahead of the parts, as the Langzeichen pill is,
	// then both roles at once, then each on its own, then the bare part. TIERS agrees on the head.
	export const KINDS: [EdgeKind, string][] = [
		['vereinfacht', 'Vereinfacht'],
		['beides', 'Signifikum & Phonetikum'],
		['signifikum', 'Signifikum'],
		['phonetikum', 'Phonetikum'],
		['komponente', 'Komponente'],
		['ref', 'Verweis'],
		['mention', 'Erwähnt']
	];
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { isBound, isLong, isUnlisted, shortGloss, type Character, type Form } from '$lib/data';
	import { aspectStep, type Graph, type GraphEdge, type GraphNode } from '$lib/graph';

	interface Props {
		graph: Graph;
		/** Where a click on a node leads — nowhere, for a node that has no page here. */
		href: (rank: number) => string | undefined;
		/**
		 * Clicks grow the graph in place: keep the scroll position and number the steps of the trail.
		 */
		grows?: boolean;
		/** The character under the pointer — bindable, so a page can highlight nodes from outside. */
		hovered?: number | null;
		/** A character from elsewhere on the page to tell about in the caption, while it is pointed at. */
		preview?: Character | null;
		/** What the page puts at the end of the caption's first line: a way on from the picture, say. */
		action?: Snippet;
		/** The picture can be dragged about and zoomed (pinch, Ctrl/⌘ + wheel, or the buttons). */
		zoomable?: boolean;
		/** The plain wheel moves the picture — only for pages that do not scroll themselves. */
		wheelPans?: boolean;
		/**
		 * Width over height of the box the picture is drawn in, rounded to a few steps — bindable,
		 * so the page can lay the graph out to fit. Unset until the box is measured.
		 */
		aspect?: number;
	}
	let {
		graph,
		href,
		grows = false,
		hovered = $bindable(null),
		preview = null,
		action,
		zoomable = false,
		wheelPans = false,
		aspect = $bindable()
	}: Props = $props();

	// one size for all: the expanded ones stand out by their colour already
	const R = 22;

	let boxW = $state(0);
	let boxH = $state(0);
	const measured = $derived(boxW > 0 && boxH > 0);
	$effect.pre(() => {
		if (measured) aspect = aspectStep(boxW / boxH);
	});

	// Where the nodes are drawn right now. A changed graph glides over from the old picture;
	// newcomers unfold from the node that was expanded.
	type Point = { x: number; y: number };
	let shown = $state.raw(new Map<number, Point>());
	const at = (n: GraphNode): Point => shown.get(n.c.rank) ?? n;

	// The part of the plane in view, once the reader has taken charge of it. Until then, and
	// again with every new start, the picture fits itself to the graph.
	type Box = { x: number; y: number; w: number; h: number };
	let custom = $state.raw<Box | null>(null);
	const root = $derived(graph.trail[0]);
	$effect.pre(() => {
		void root;
		custom = null;
	});

	const inView = (v: Box, p: Point, inset = 40) =>
		p.x > v.x + inset && p.x < v.x + v.w - inset && p.y > v.y + inset && p.y < v.y + v.h - inset;
	const centredOn = (v: Box, p: Point): Box => ({ ...v, x: p.x - v.w / 2, y: p.y - v.h / 2 });

	$effect.pre(() => {
		const g = graph;
		// nothing is shown before the box is measured, and the graph laid out to fit it
		if (!measured || !g.aspect) return;
		let frame = 0;
		untrack(() => {
			// the last node folded up again: the picture is simply empty
			if (!g.nodes.length) return void (shown = new Map());
			// a step taken out of sight — from a card, say — pulls the view along
			const newest = g.nodes.find((n) => n.c.rank === g.trail[g.trail.length - 1])!;
			const view = custom;
			const goal = view && !inView(view, newest) ? centredOn(view, newest) : null;
			let steered = view;

			const origin = shown.get(g.trail[g.trail.length - 1]);
			const from = new Map(g.nodes.map((n) => [n.c.rank, shown.get(n.c.rank) ?? origin ?? n]));
			const still = shown.size === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches;
			const start = performance.now();
			const step = (now: number) => {
				const t = still ? 1 : Math.min(1, (now - start) / 450);
				const k = 1 - (1 - t) ** 3;
				shown = new Map(
					g.nodes.map((n) => {
						const f = from.get(n.c.rank)!;
						return [n.c.rank, { x: f.x + (n.x - f.x) * k, y: f.y + (n.y - f.y) * k }];
					})
				);
				// ... unless the reader moves it meanwhile
				if (goal && view && custom === steered) {
					custom = steered = { ...view, x: view.x + (goal.x - view.x) * k, y: view.y + (goal.y - view.y) * k };
				}
				if (t < 1) frame = requestAnimationFrame(step);
			};
			step(start);
		});
		return () => cancelAnimationFrame(frame);
	});

	const fit = $derived.by((): Box => {
		const pad = R + 14;
		// an empty picture is framed around the middle, where the next node will be
		const xs = graph.nodes.length ? graph.nodes.map((n) => at(n).x) : [0];
		const ys = graph.nodes.length ? graph.nodes.map((n) => at(n).y) : [0];
		// the shape of the box on the screen, so a zoom by hand starts from all of the picture;
		// never zoom in further than 300 units across its shorter side, or a lone node fills it
		const a = measured ? boxW / boxH : 1;
		const short = Math.max(
			(Math.max(...xs) - Math.min(...xs) + 2 * pad) / a,
			Math.max(...ys) - Math.min(...ys) + 2 * pad,
			300 / Math.min(a, 1)
		);
		const [w, h] = [short * a, short];
		const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
		const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
		return { x: cx - w / 2, y: cy - h / 2, w, h };
	});
	const viewBox = $derived(custom ?? fit);

	// A narrow screen squeezes the picture, and the edges with it, till their colours are hard to
	// tell apart; `--thin` thickens them back to what they would be at one unit per pixel.
	const thin = $derived(boxW && boxH ? Math.max(1, viewBox.w / boxW, viewBox.h / boxH) : 1);

	// --- Moving and zooming. All of it works on the viewBox, so the rest need not know about it.
	let svg = $state<SVGSVGElement>();
	const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

	/** Keeps the middle of the view over the graph, so the picture cannot get lost. */
	function look(v: Box) {
		const cx = clamp(v.x + v.w / 2, fit.x, fit.x + fit.w);
		const cy = clamp(v.y + v.h / 2, fit.y, fit.y + fit.h);
		custom = { ...v, x: cx - v.w / 2, y: cy - v.h / 2 };
	}
	/** Moves the picture by a distance on the screen. */
	function panBy(dx: number, dy: number) {
		const perUnit = svg!.getScreenCTM()!.a;
		look({ ...viewBox, x: viewBox.x - dx / perUnit, y: viewBox.y - dy / perUnit });
	}
	/** Zooms by `factor`; the spot under the given point of the screen stays where it is. */
	function zoomAt(factor: number, clientX: number, clientY: number) {
		const v = viewBox;
		const w = clamp(v.w / factor, 220, Math.max(fit.w * 2.5, v.w));
		const by = v.w / w;
		const p = new DOMPoint(clientX, clientY).matrixTransform(svg!.getScreenCTM()!.inverse());
		look({ x: p.x - (p.x - v.x) / by, y: p.y - (p.y - v.y) / by, w, h: v.h / by });
	}
	function zoomBy(factor: number) {
		const box = svg!.getBoundingClientRect();
		zoomAt(factor, box.left + box.width / 2, box.top + box.height / 2);
	}

	// one pointer drags, two pinch; a drag that starts on a node must not end as a click on it
	const pointers = new Map<number, Point>();
	let dragged = false;
	let grabbing = $state(false);
	function onPointerDown(e: PointerEvent) {
		if (!zoomable || (e.pointerType === 'mouse' && e.button !== 0)) return;
		if (pointers.size === 0) dragged = false;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
	}
	function onPointerMove(e: PointerEvent) {
		const last = pointers.get(e.pointerId);
		if (!last) return;
		const now = { x: e.clientX, y: e.clientY };
		if (!dragged) {
			if (Math.hypot(now.x - last.x, now.y - last.y) < 4) return;
			dragged = grabbing = true;
		}
		// not before it is a drag: a captured pointer would take the click away from the node
		svg!.setPointerCapture(e.pointerId);
		const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
		if (other) {
			const factor =
				Math.hypot(now.x - other.x, now.y - other.y) / (Math.hypot(last.x - other.x, last.y - other.y) || 1);
			zoomAt(factor, (now.x + other.x) / 2, (now.y + other.y) / 2);
			panBy((now.x - last.x) / 2, (now.y - last.y) / 2);
		} else {
			panBy(now.x - last.x, now.y - last.y);
		}
		pointers.set(e.pointerId, now);
	}
	function onPointerUp(e: PointerEvent) {
		pointers.delete(e.pointerId);
		if (pointers.size === 0) grabbing = false;
	}
	function onClickCapture(e: MouseEvent) {
		if (!dragged) return;
		e.preventDefault();
		e.stopPropagation();
		dragged = false;
	}

	// by hand, as the listener must not be passive
	$effect(() => {
		if (!zoomable || !svg) return;
		const pans = wheelPans;
		const el = svg;
		const onWheel = (e: WheelEvent) => {
			const unit = e.deltaMode === 1 ? 16 : 1;
			if (e.ctrlKey || e.metaKey) {
				// a pinch on a trackpad arrives as Ctrl + wheel, in small doses
				e.preventDefault();
				zoomAt(2 ** (-clamp(e.deltaY * unit, -50, 50) * 0.01), e.clientX, e.clientY);
			} else if (pans) {
				e.preventDefault();
				panBy(-e.deltaX * unit, -e.deltaY * unit);
			}
		};
		// Safari has events of its own for a pinch on the trackpad; `scale` counts from its start
		let pinched = 1;
		const onGesture = (e: Event) => {
			e.preventDefault();
			const { scale, clientX, clientY } = e as Event & { scale: number; clientX: number; clientY: number };
			if (e.type === 'gesturechange') zoomAt(scale / pinched, clientX, clientY);
			pinched = e.type === 'gesturestart' ? 1 : scale;
		};
		el.addEventListener('wheel', onWheel, { passive: false });
		el.addEventListener('gesturestart', onGesture);
		el.addEventListener('gesturechange', onGesture);
		return () => {
			el.removeEventListener('wheel', onWheel);
			el.removeEventListener('gesturestart', onGesture);
			el.removeEventListener('gesturechange', onGesture);
		};
	});

	/** Brings a node into view, for those who walk the graph with the keyboard. */
	function reveal(n: GraphNode) {
		if (custom && !inView(custom, at(n))) look(centredOn(custom, at(n)));
	}

	/** The edge as a line between the two circles' rims, leaving room for the arrowhead. */
	function line(e: GraphEdge) {
		const [s, t] = [at(e.source), at(e.target)];
		const dx = t.x - s.x;
		const dy = t.y - s.y;
		const len = Math.hypot(dx, dy) || 1;
		const [ux, uy] = [dx / len, dy / len];
		const a = R;
		const b = R + 5;
		return {
			x1: s.x + ux * a,
			y1: s.y + uy * a,
			x2: t.x - ux * b,
			y2: t.y - uy * b
		};
	}

	const touches = (e: GraphEdge, rank: number) => e.source.c.rank === rank || e.target.c.rank === rank;
	// what is hovered elsewhere on the page need not be part of the graph
	const focus = $derived(graph.nodes.some((n) => n.c.rank === hovered) ? hovered : null);
	// only the growing graph is crowded enough to need the rest dimmed around what is pointed at
	const dimmed = $derived(grows ? focus : null);
	const lit = $derived.by(() => {
		if (dimmed === null) return null;
		const set = new Set([dimmed]);
		for (const e of graph.edges) {
			if (touches(e, dimmed)) set.add(e.source.c.rank).add(e.target.c.rank);
		}
		return set;
	});
	const newest = $derived(graph.trail[graph.trail.length - 1]);
	const info = $derived(preview ?? graph.nodes.find((n) => n.c.rank === (focus ?? newest))?.c);

	// a part only to be seen in an older form gets its own head; the Japanese variant is not told apart
	const HEAD: Record<Form, string> = { heute: '', traditionell: '-trad', historisch: '-hist', japanisch: '' };
	// the legend names the ties the picture actually holds
	const keys = $derived(KINDS.filter(([kind]) => graph.edges.some((e) => e.kind === kind)));
	const historical = $derived(graph.edges.some((e) => e.form === 'historisch'));
	const traditional = $derived(graph.edges.some((e) => e.form === 'traditionell'));
	const hasBound = $derived(graph.nodes.some((n) => isBound(n.c)));
	const hasUnlisted = $derived(graph.nodes.some((n) => isUnlisted(n.c)));

	function label(c: Character, step: number | null) {
		if (isBound(c)) return `Signifikum ${c.char} „${c.signifikum.meaning}“`;
		if (isLong(c))
			return `Langzeichen ${c.char} zu ${c.short.map((s) => s.char).join(' und ')}${grows && step !== null ? `, Schritt ${step}` : ''}`;
		const gloss = shortGloss(c);
		const said = `${c.char} ${c.pinyin.join(', ')}${gloss ? ` „${gloss}“` : ''}`.trim();
		const at = grows && step !== null ? `, Schritt ${step}` : '';
		return isUnlisted(c) ? `${said}, ohne eigenen Eintrag${at}` : `Nr. ${c.rank} ${said}${at}`;
	}
</script>

<figure>
	<div class="canvas" bind:clientWidth={boxW} bind:clientHeight={boxH}>
		<svg
			bind:this={svg}
			viewBox="{viewBox.x} {viewBox.y} {viewBox.w} {viewBox.h}"
			role="group"
			aria-label={graph.nodes.length ? `Graph der Zeichen rund um ${graph.nodes[0].c.char}` : 'Leerer Graph'}
			class:zoomable
			class:grabbing
			class:unplaced={!measured || !graph.aspect}
			style:--thin={thin}
			onpointerdown={onPointerDown}
			onpointermove={onPointerMove}
			onpointerup={onPointerUp}
			onpointercancel={onPointerUp}
			onclickcapture={onClickCapture}
			ondragstart={(e) => e.preventDefault()}
		>
			<defs>
				{#each KINDS as [kind] (kind)}
					<marker
						id="arrow-{kind}"
						viewBox="0 0 10 10"
						refX="5"
						refY="5"
						markerWidth="7"
						markerHeight="7"
						orient="auto-start-reverse"
					>
						<path d="M0,1 L10,5 L0,9 z" class="head {kind}" />
					</marker>
					<!-- a part only to be seen in an older form: an open head of two curved strokes, the classical kind -->
					<marker
						id="arrow-{kind}-hist"
						viewBox="0 0 10 10"
						refX="5"
						refY="5"
						markerWidth="8"
						markerHeight="8"
						orient="auto-start-reverse"
					>
						<path d="M1.5,1.5 Q5,4.4 9,5 Q5,5.6 1.5,8.5 M0,5 H9" class="head hist {kind}" />
					</marker>
					<!-- a part only to be seen in the long form: a hollow head -->
					<marker
						id="arrow-{kind}-trad"
						viewBox="0 0 10 10"
						refX="5"
						refY="5"
						markerWidth="7"
						markerHeight="7"
						orient="auto-start-reverse"
					>
						<path d="M1,1.6 L9,5 L1,8.4 z" class="head trad {kind}" />
					</marker>
				{/each}
			</defs>

			<g class="edges" aria-hidden="true">
				{#each graph.edges as e (e.source.c.rank + '-' + e.target.c.rank + e.kind)}
					<line
						{...line(e)}
						class={e.kind}
						class:dim={dimmed !== null && !touches(e, dimmed)}
						marker-end="url(#arrow-{e.kind}{HEAD[e.form ?? 'heute']})"
					/>
				{/each}
			</g>

			{#each graph.nodes as n (n.c.rank)}
				{@const p = at(n)}
				{@const bound = isBound(n.c)}
				{@const link = href(n.c.rank)}
				<svelte:element
					this={link ? 'a' : 'g'}
					href={link}
					tabindex={link ? undefined : 0}
					role={link ? undefined : 'img'}
					data-sveltekit-noscroll={grows && link ? '' : undefined}
					data-etymography={n.c.rank > 0 ? n.c.rank : undefined}
					class="node"
					class:bound
					class:unlisted={isUnlisted(n.c)}
					class:open={n.step !== null}
					class:dim={lit !== null && !lit.has(n.c.rank)}
					class:pointed={n.c.rank === focus}
					aria-label={label(n.c, n.step)}
					onpointerenter={() => (hovered = n.c.rank)}
					onpointerleave={() => (hovered = null)}
					onfocus={() => ((hovered = n.c.rank), reveal(n))}
					onblur={() => (hovered = null)}
				>
					<circle class="shape" cx={p.x} cy={p.y} r={R} />
					{#if bound}
						<!-- a second rim, for a part that is no character of its own -->
						<circle class="rim" cx={p.x} cy={p.y} r={R - 4} />
					{/if}
					<text x={p.x} y={p.y} lang={isLong(n.c) ? 'zh-Hant' : 'zh-Hans'} font-size={R}>{n.c.char}</text>
					{#if grows && n.step !== null && graph.trail.length > 1}
						<!-- on the rim, up and to the right -->
						<circle class="badge" cx={p.x + 16} cy={p.y - 16} r="9" />
						<text class="badge" x={p.x + 16} y={p.y - 16} font-size="11">{n.step}</text>
					{/if}
				</svelte:element>
			{/each}
		</svg>
		{#if zoomable}
			<div class="zoom" role="group" aria-label="Ausschnitt">
				<button type="button" title="Vergrößern" aria-label="Vergrößern" onclick={() => zoomBy(1.4)}>+</button>
				<button type="button" title="Verkleinern" aria-label="Verkleinern" onclick={() => zoomBy(1 / 1.4)}>−</button>
				<button
					type="button"
					title="Alles zeigen"
					aria-label="Alles zeigen"
					disabled={!custom}
					onclick={() => (custom = null)}
				>
					<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
						<path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
					</svg>
				</button>
			</div>
		{/if}
	</div>

	<figcaption>
		<div class="top">
			<p class="info">
				{#if !info}
					<!-- nothing to tell about, but the line keeps its height -->
					<span class="rank">&nbsp;</span>
				{:else if isBound(info)}
					<span class="rank">Signifikum</span>
					<span lang="zh-Hans">{info.signifikum.forms.map((f) => f.glyph).join(' ')}</span>
				{:else if isUnlisted(info)}
					<span class="rank">ohne Eintrag</span>
					<span lang="zh-Hans">{info.char}</span>
				{:else if isLong(info)}
					<span class="rank">Langzeichen zu {info.short.map((s) => `Nr. ${s.rank}`).join(', ')}</span>
					<span lang="zh-Hant">{info.char}</span>
				{:else}
					<span class="rank">Nr. {info.rank}</span>
					<span lang="zh-Hans">{info.char}</span>
				{/if}
				{#if info}
					<span class="pinyin">{info.pinyin.join(' · ')}</span>
					{#if shortGloss(info)}<span class="gloss" title={shortGloss(info)}>{shortGloss(info)}</span>{/if}
				{/if}
			</p>
			{@render action?.()}
		</div>
		<div class="foot">
			<p class="legend">
				{#each keys as [kind, label] (kind)}
					<span class="edge {kind}">{label}</span>
				{/each}
				{#if traditional}
					<span class="form"
						><svg class="hist-head trad-head" viewBox="0 0 10 10" aria-hidden="true"
							><path d="M1,1.6 L9,5 L1,8.4 z" /></svg
						> Langzeichen</span
					>
				{/if}
				{#if historical}
					<span class="form"
						><svg class="hist-head" viewBox="0 0 10 10" aria-hidden="true"
							><path d="M1.5,1.5 Q5,4.4 9,5 Q5,5.6 1.5,8.5 M0,5 H9" /></svg
						> historisch</span
					>
				{/if}
				{#if hasBound}
					<span class="node"><span class="key-bound"></span> Signifikum ohne Eintrag</span>
				{/if}
				{#if hasUnlisted}
					<span class="node"><span class="key-unlisted"></span> ohne Eintrag</span>
				{/if}
			</p>
		</div>
	</figcaption>
</figure>

<style>
	figure {
		margin: 0;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		overflow: hidden;
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
	}
	/* The picture fits itself into whatever box the page hands to the figure. */
	.canvas {
		position: relative;
		min-height: 16rem;
	}
	.canvas > svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	/* until the box is measured and the graph laid out to fit it */
	svg.unplaced {
		visibility: hidden;
	}
	svg.zoomable {
		cursor: grab;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	svg.grabbing,
	svg.grabbing .node {
		cursor: grabbing;
	}

	.zoom {
		position: absolute;
		top: 0.6rem;
		right: 0.6rem;
		display: grid;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface);
		overflow: hidden;
	}
	.zoom button {
		display: grid;
		place-items: center;
		width: 1.9rem;
		height: 1.9rem;
		font: inherit;
		font-size: var(--text-xl);
		line-height: 1;
		color: var(--muted);
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
	}
	.zoom button + button {
		border-top: 1px solid var(--line);
	}
	.zoom button:hover:not(:disabled) {
		color: var(--accent);
	}
	.zoom button:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.zoom path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	line {
		stroke-width: calc(1.5px * var(--thin, 1));
		transition: opacity 0.12s;
	}
	/* colour tells what the two have to do with each other, as on the entry's components */
	line.signifikum {
		stroke: var(--accent);
	}
	line.phonetikum {
		stroke: var(--phon);
	}
	line.beides {
		stroke: var(--both);
	}
	line.komponente {
		stroke: var(--comp);
	}
	line.vereinfacht {
		stroke: var(--ink);
	}
	line.ref {
		stroke: var(--muted);
	}
	line.mention {
		stroke: var(--muted);
		stroke-dasharray: 4 4;
		opacity: 0.65;
	}
	.head.signifikum {
		fill: var(--accent);
	}
	.head.phonetikum {
		fill: var(--phon);
	}
	.head.beides {
		fill: var(--both);
	}
	.head.komponente {
		fill: var(--comp);
	}
	.head.vereinfacht {
		fill: var(--ink);
	}
	.head.ref,
	.head.mention {
		fill: var(--muted);
	}
	.head.hist {
		fill: none;
		stroke-width: 1.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.head.hist.signifikum {
		stroke: var(--accent);
	}
	.head.hist.phonetikum {
		stroke: var(--phon);
	}
	.head.hist.beides {
		stroke: var(--both);
	}
	.head.hist.komponente {
		stroke: var(--comp);
	}
	/* filled with the ground, so the line stops at the head's back */
	.head.trad {
		fill: var(--surface);
		stroke-width: 1.4;
		stroke-linejoin: round;
	}
	.head.trad.signifikum {
		stroke: var(--accent);
	}
	.head.trad.phonetikum {
		stroke: var(--phon);
	}
	.head.trad.beides {
		stroke: var(--both);
	}
	.head.trad.komponente {
		stroke: var(--comp);
	}

	.node {
		cursor: pointer;
		transition: opacity 0.12s;
		outline: none;
	}
	circle {
		fill: var(--bg);
		stroke: var(--line);
		stroke-width: 1.5;
	}
	text {
		fill: var(--ink);
		text-anchor: middle;
		dominant-baseline: central;
		pointer-events: none;
	}
	.node circle.rim {
		fill: none;
		stroke-width: 1;
	}
	/* a dashed rim, for a glyph Guder uses that is not on his list */
	.node.unlisted circle {
		stroke-dasharray: 2 3;
	}
	.node.unlisted text {
		fill: var(--muted);
	}
	.node.open circle {
		fill: var(--accent);
		stroke: var(--accent);
	}
	/* the second rim of a Signifikum stays, cut out of the fill */
	.node.open circle.rim {
		stroke: var(--surface);
	}
	.node.open text {
		fill: var(--surface);
	}
	.node circle.badge {
		fill: var(--surface);
		stroke: var(--accent);
		stroke-width: 1.5;
	}
	.node text.badge {
		fill: var(--accent);
		font-family: var(--font-ui);
		font-weight: 600;
	}
	/* `pointed`: the character is under the pointer somewhere else on the page — in a card, say */
	.node:hover circle,
	.node:focus-visible circle,
	.node.pointed circle {
		stroke: var(--accent);
		stroke-width: 2.5;
	}
	/* an expanded node wears the accent already: pointed at, its rim turns to ink */
	.node.open:hover .shape,
	.node.open:focus-visible .shape,
	.node.open.pointed .shape {
		stroke: var(--ink);
	}
	.dim {
		opacity: 0.2;
	}
	line.mention.dim {
		opacity: 0.12;
	}

	/* `--caption-inset`: a page can set the caption in as far as its other cards */
	figcaption {
		border-top: 1px solid var(--line);
		padding: 0.6rem var(--caption-inset, 0.9rem);
		font-size: var(--text-base);
	}
	figcaption p {
		margin: 0;
	}
	/* the line of what is pointed at, and the page's action at its end */
	.top {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	/* one line, whatever is pointed at: a long gloss is cut short rather than move the picture,
	   and anything longer still is cut off before the action */
	.info {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		min-height: 1.6rem;
		white-space: nowrap;
		/* nor may the unbroken line widen the figure */
		contain: inline-size;
	}
	.info .gloss {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.info [lang] {
		font-size: var(--text-xl);
	}
	.rank,
	.gloss,
	.legend {
		color: var(--muted);
	}
	.pinyin {
		color: var(--accent);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.2rem 1rem;
		margin-top: 0.2rem;
	}
	.legend {
		font-size: var(--text-sm);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 0.5rem;
		row-gap: 0.35rem;
	}
	/* an edge's colour is its pill, as the entry's components: the roles wear their soft colour,
	   the other ties a plain outline; a dashed rim keeps the mention's dashed line */
	.legend > span {
		white-space: nowrap;
	}
	.edge {
		padding: 0.05rem 0.55rem;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		/* room for the dashed rim of a mention, so the pill doesn't shift */
		border: 1px solid transparent;
	}
	.edge.phonetikum {
		background: var(--phon-soft);
		color: var(--phon);
	}
	.edge.beides {
		background: var(--both-soft);
		color: var(--both);
	}
	.edge.komponente {
		background: var(--comp-soft);
		color: var(--comp-ink);
	}
	.edge.vereinfacht {
		background: none;
		color: var(--ink);
		border-color: var(--ink);
	}
	.edge.ref {
		background: none;
		color: var(--muted);
		border-color: var(--line);
	}
	.edge.mention {
		background: none;
		color: var(--muted);
		border-color: var(--line);
		border-style: dashed;
	}
	.key-bound {
		display: inline-block;
		width: 0.7rem;
		height: 0.7rem;
		margin-right: 0.2rem;
		vertical-align: middle;
		border: 3px double var(--muted);
		border-radius: 50%;
	}
	.key-unlisted {
		display: inline-block;
		width: 0.7rem;
		height: 0.7rem;
		margin-right: 0.2rem;
		vertical-align: middle;
		background: var(--bg);
		border: 1.5px dashed var(--line);
		border-radius: 50%;
	}
	.hist-head {
		width: 0.7rem;
		height: 0.7rem;
		margin-right: 0.2rem;
		vertical-align: middle;
	}
	.hist-head path {
		fill: none;
		stroke: var(--muted);
		stroke-width: 1.4;
		stroke-linecap: round;
	}
	.trad-head path {
		stroke-linejoin: round;
	}
</style>
