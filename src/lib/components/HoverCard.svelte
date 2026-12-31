<script lang="ts">
	import { tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import type { Character, Guzi } from '$lib/data';
	import Prose from './Prose.svelte';
	import StrokeGlyph from './StrokeGlyph.svelte';

	/**
	 * Guder's text of a character, in a card that opens where the mouse rests on its glyph. A glyph
	 * takes part through its `data-etymography` attribute, which holds the character's rank. Touch
	 * is left alone: a tap leads to the entry already.
	 */
	let { guzi }: { guzi: Guzi } = $props();

	// how long the mouse rests on a glyph before its card opens
	const REST = 350;
	// how long an open card waits for the mouse to cross over to it, or on to the next glyph
	const CROSS = 200;
	// px between the glyph and the card, and between the card and the window's edge
	const GAP = 6;
	const MARGIN = 8;

	let card = $state<HTMLElement>();
	let entry = $state<Character | null>(null);
	/** The glyph's own tooltip, said in the card instead, which it would otherwise cover. */
	let note = $state<string | null>(null);
	let pos = $state<{ top: number; left: number; height: number } | null>(null);

	// the glyph the card is open for, and the one it is about to open for
	let anchor: HTMLElement | SVGElement | null = null;
	let pending: HTMLElement | SVGElement | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function glyphAt(target: Element) {
		const el = target.closest<HTMLElement | SVGElement>('[data-etymography]');
		const c = el && guzi.byRank.get(Number(el.dataset.etymography));
		// on its own entry the text is on the page already
		return c && c !== page.data.character ? el : null;
	}

	function onOver(e: PointerEvent) {
		if (e.pointerType !== 'mouse' || e.buttons) return;
		const target = e.target as Element;
		// no cards inside the card: its glyphs are links and no more
		const el = card?.contains(target) ? anchor : glyphAt(target);
		if (el === anchor) {
			clearTimeout(timer);
			pending = anchor;
			return;
		}
		if (el === pending) return;
		clearTimeout(timer);
		pending = el;
		if (el) timer = setTimeout(() => show(el), entry ? CROSS : REST);
		else if (entry) timer = setTimeout(hide, CROSS);
	}

	async function show(el: HTMLElement | SVGElement) {
		hide();
		anchor = pending = el;
		note = el.getAttribute('title') || null;
		if (note) el.removeAttribute('title');
		entry = guzi.byRank.get(Number(el.dataset.etymography))!;
		// measured at its full height out of sight, then placed, before the browser paints it
		await tick();
		if (anchor === el) place(el);
	}

	function place(el: Element) {
		if (!card) return;
		const at = el.getBoundingClientRect();
		const { clientWidth: vw, clientHeight: vh } = document.documentElement;
		const w = card.offsetWidth;
		const h = card.scrollHeight;
		// below the glyph, unless it fits only above, or there is more room above for a long text
		const below = vh - at.bottom - GAP - MARGIN;
		const above = at.top - GAP - MARGIN;
		const down = h <= below || below >= above;
		const height = Math.min(h, down ? below : above);
		pos = {
			top: down ? at.bottom + GAP : at.top - GAP - height,
			left: Math.max(MARGIN, Math.min(at.left + at.width / 2 - w / 2, vw - w - MARGIN)),
			height
		};
	}

	function hide() {
		clearTimeout(timer);
		if (anchor && note) anchor.setAttribute('title', note);
		anchor = pending = null;
		entry = note = pos = null;
	}

	// whatever moves the page or the picture under the card leaves it pointing at nothing
	const away = (e: Event) => {
		if (entry && !card?.contains(e.target as Node)) hide();
	};

	afterNavigate(hide);
</script>

<svelte:document
	onpointerover={onOver}
	onpointerout={(e) => !e.relatedTarget && entry && (clearTimeout(timer), (timer = setTimeout(hide, CROSS)))}
	onpointerdown={away}
	onwheel={away}
	onscrollcapture={away}
	onkeydown={(e) => e.key === 'Escape' && hide()}
/>
<svelte:window onresize={hide} />

{#if entry}
	<aside
		class="card"
		aria-label="Etymographie von {entry.char}"
		bind:this={card}
		style:top="{pos?.top ?? 0}px"
		style:left="{pos?.left ?? 0}px"
		style:max-height={pos ? `${pos.height}px` : null}
		style:visibility={pos ? null : 'hidden'}
	>
		<div class="head">
			<StrokeGlyph {entry} />
			<p>
				Nr. {entry.rank}{#if note}<span> · {note}</span>{/if}
			</p>
		</div>
		<Prose {guzi} {entry} />
	</aside>
{/if}

<style>
	.card {
		position: fixed;
		z-index: 30;
		width: min(26rem, calc(100vw - 16px));
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0.7rem 0.95rem 0.8rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		--prose-size: var(--text-base);
		--prose-leading: 1.6;
	}
	/* the glyph as view Z draws it, the rank beside it */
	.head {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		margin: 0 0 0.4rem;
		font-size: 2.6rem;
	}
	.head p {
		margin: 0;
		font-size: var(--text-xs);
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
</style>
