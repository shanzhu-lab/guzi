<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		CJK_ALL,
		isBound,
		isLong,
		isUnlisted,
		nodeOfGlyph,
		characterOf,
		randomCharacter,
		shortGloss
	} from '$lib/data';
	import {
		explore,
		FILTERS,
		GRAPH,
		LETTERS,
		readTrail,
		sift,
		ties,
		writeTrail,
		type Address,
		type Filter
	} from '$lib/graph';
	import { search } from '$lib/search';
	import { searchbar } from '$lib/searchbar.svelte';
	import { Share } from '$lib/share.svelte';
	import Dice from '$lib/components/Dice.svelte';
	import Prose from '$lib/components/Prose.svelte';
	import RefGraph, { KINDS } from '$lib/components/RefGraph.svelte';
	import ShareIcon from '$lib/components/ShareIcon.svelte';

	let { data } = $props();
	const guzi = $derived(data.guzi);

	// an address naming no known character starts where the app's name does: 顾, Nr. 815
	const START = 815;

	// The trail lives in the URL (?z=12,45,7): every step can be shared, and "back" takes it back.
	// Every character folded up again leaves an empty one (?z=), and an empty picture.
	// Some characters bring along a crowd of neighbours: entries they are a part of, glyphs that
	// merely turn up in a text. Each one can be told to leave a kind of tie out, and carries that
	// setting as a letter behind its id (?z=12e,45s). See `readTrail` for the letters.
	const address = $derived.by(() => {
		const z = page.url.searchParams.get('z') ?? '';
		const read = readTrail(guzi, z, page.url.searchParams.get('q'));
		// an address naming none but unknown characters still opens a picture
		if (!z.trim() || read.trail.length) return read;
		return { ...read, trail: [START] };
	});
	// the shape of the picture's box, which the layout spreads out to fit
	let aspect = $state<number>();
	const grown = $derived(explore(guzi, address.trail, { aspect, params: GRAPH }));
	const graph = $derived(sift(guzi, grown, address.filters));
	const trail = $derived(graph.trail.map((rank) => characterOf(guzi, rank)!));

	const at = (next: Address) => `${resolve('/graph')}?z=${writeTrail(next)}`;
	/** The letters every character in the picture leaves out, and so the ones a newcomer starts with. */
	const shared = $derived(
		new Set(FILTERS.filter((f) => graph.trail.length && graph.trail.every((r) => address.filters.get(r)?.has(f))))
	);
	/** A character joins with the letters the others agree on, so that the picture stays as it reads. */
	function extend(rank: number, also: Filter[] = []) {
		const filters = new Map(address.filters).set(rank, new Set([...shared, ...also]));
		return at({ ...address, trail: [...graph.trail, rank], filters });
	}
	/** A click expands a character — or folds it up again, and it takes its settings with it. */
	function toggle(rank: number) {
		if (!graph.trail.includes(rank)) return extend(rank);
		const filters = new Map(address.filters);
		filters.delete(rank);
		return at({ ...address, trail: graph.trail.filter((r) => r !== rank), filters });
	}

	/** The address with some kinds of tie left out at some characters, or asked back there. */
	function leave(ranks: number[], kinds: Filter[], out: boolean) {
		const filters = new Map(graph.trail.map((r) => [r, new Set(address.filters.get(r))]));
		for (const r of ranks) {
			for (const f of kinds)
				if (out) filters.get(r)?.add(f);
				else filters.get(r)?.delete(f);
		}
		return at({ ...address, filters });
	}

	// The two loosest kinds of tie are the ones that crowd a picture, and one switch leaves out
	// both, for every character in the picture and so, through `shared`, for later ones too.
	const LOOSE: Filter[] = ['v', 'e'];
	const NAMES: Record<string, { one: string; many: string }> = {
		v: { one: 'Verweis', many: 'Verweise' },
		e: { one: 'Erwähnung', many: 'Erwähnungen' }
	};
	/**
	 * What the switch takes away, counted in the picture as it is with all of them, so that the
	 * count stays while they are out. Of one kind alone it says which, since only there does the
	 * number belong to a single word. Where the picture has neither, there is nothing to switch.
	 */
	const loose = $derived.by(() => {
		const counts = LOOSE.map((f) => [f, ties(guzi, grown, f, graph.trail)] as const).filter(([, n]) => n);
		if (!counts.length) return '';
		const sum = counts.reduce((n, [, c]) => n + c, 0);
		// the switch says "Alle", unless the picture has a single such tie in it
		if (counts.length > 1) return `Alle ${sum} Verweise und Erwähnungen`;
		const [f, n] = counts[0];
		return n === 1 ? NAMES[f].one : `Alle ${n} ${NAMES[f].many}`;
	});
	const TITLE = 'Verweise mit „Nr.“ und Zeichen, die im Text eines anderen nur erwähnt werden';

	// --- The matrix: every kind of tie the picture holds, by every character in it. A field
	// switches one kind at one character, the name of a row or the character over a column all of theirs.
	//
	// A row per letter, not per kind, so the legend's "Signifikum & Phonetikum" has none of its own:
	// such a part plays both roles, and a character loses it only once it leaves out both. Asking
	// for the Signifika still means it, so neither row alone takes it away and neither counts it.
	// A row is shown where some field has a number to switch, not merely where the picture holds
	// a tie of that kind: the ties between two characters neither of them expanded belong to no
	// field, since no letter of theirs can reach them.
	const ROWS = KINDS.filter(([kind]) => LETTERS[kind].length === 1).map(
		([kind, label]) => [kind, label, LETTERS[kind][0]] as const
	);
	let settings = $state(false);
	let panel = $state<HTMLElement>();
	let picture = $state<HTMLElement>();
	const rows = $derived(
		ROWS.map(([kind, label, f]) => {
			// counted with everything in the picture, so that a field keeps its number while it is off
			const cells = trail.map((c) => {
				return { c, n: ties(guzi, grown, f, [c.rank]), out: !!address.filters.get(c.rank)?.has(f) };
			});
			const live = cells.filter((cell) => cell.n);
			return { kind, label, f, cells, out: live.length > 0 && live.every((cell) => cell.out) };
		}).filter((row) => row.cells.some((cell) => cell.n))
	);
	/** Whether each character has every one of its fields switched off, in the order of the trail. */
	const columns = $derived(
		trail.map((_, i) => {
			const live = rows.map((row) => row.cells[i]).filter((cell) => cell.n);
			return live.length > 0 && live.every((cell) => cell.out);
		})
	);
	/** Whether any field at all is switched off, which is what the corner has to put back. */
	const filtered = $derived(rows.some((row) => row.cells.some((cell) => cell.n && cell.out)));
	const go = (href: string) => goto(href, { noScroll: true, keepFocus: true });
	// the switch beside the matrix belongs to it: switching the loose ties leaves the matrix open,
	// so that what the click did can be read off the fields
	function outside(e: PointerEvent) {
		// as a sheet it is closed by its own corner alone: the page below it is there to be
		// scrolled and touched, and a tap that shut the sheet would take the picture away again
		if (stacked.current) return;
		if (settings && !(e.target as Element).closest('.settings, .standard')) settings = false;
	}
	/** Opening the sheet brings the picture it filters up with it, since the button sits below the
	 *  deck, a screen or more away from what the fields switch. */
	function toggleSettings() {
		settings = !settings;
		if (!settings || !stacked.current) return;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		picture?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
	}
	/** Closing hands the button its focus back, without the page following it down: as a sheet the
	 *  button lies below the deck, and the picture is what the reader is looking at. */
	function shut() {
		settings = false;
		panel?.parentElement?.querySelector<HTMLElement>('.detail')?.focus({ preventScroll: true });
	}
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || !settings) return;
		shut();
	}

	// --- Typed into the search above: a character, a word or a whole sentence joins the trail,
	// glyph by glyph. Pinyin, German or a rank joins as the best hit of the search, the one Enter
	// opens on the list. What is left in the field is what could not join.
	let notice = $state('');
	function add(typed: string): string {
		const glyphs = [...new Set(typed.match(CJK_ALL) ?? [])];
		if (!glyphs.length) {
			const [hit] = typed.trim() ? search(data.searchIndex, typed) : [];
			notice = typed.trim() && !hit ? `Kein Zeichen passt zu „${typed.trim()}“.` : '';
			if (!hit) return typed;
			if (graph.trail.includes(hit.rank)) touch(hit.rank);
			else goto(extend(hit.rank), { noScroll: true, keepFocus: true });
			return '';
		}
		const found = glyphs.flatMap((g) => nodeOfGlyph(guzi, g)?.rank ?? []);
		const missing = glyphs.filter((g) => !nodeOfGlyph(guzi, g));
		notice = missing.length
			? `${missing.join(' ')} ${missing.length === 1 ? 'kommt' : 'kommen'} bei Guder nicht vor.`
			: '';
		// a glyph that turns up twice, or as simplified and traditional form, is one node
		const fresh = [...new Set(found)].filter((r) => !graph.trail.includes(r));
		if (!fresh.length) {
			if (found.length) touch(found[found.length - 1]);
			return missing.join('');
		}
		// One character joins like a click on it. Several are about how they hang together: their
		// mentions stay out, or a sentence would bury itself under its neighbours.
		if (fresh.length === 1) goto(extend(fresh[0]), { noScroll: true, keepFocus: true });
		else {
			const filters = new Map(address.filters);
			for (const r of fresh) filters.set(r, new Set([...shared, 'e' as Filter]));
			goto(at({ ...address, trail: [...graph.trail, ...fresh], filters }), { noScroll: true, keepFocus: true });
		}
		return missing.join('');
	}
	$effect(() => {
		searchbar.action = {
			label: 'Zeichen zum Graphen hinzufügen',
			placeholder: 'Zum Graphen hinzufügen: 汉字, 顺藤摸瓜, xiang, Wasser …',
			submit: add,
			input: () => (notice = '')
		};
		return () => (searchbar.action = null);
	});

	let hovered = $state<number | null>(null);

	// The characters in a card's text belong to the graph as well: pointing at one lights up its
	// node, a click expands it — or turns to its card, if it is expanded already.
	const linked = (e: Event) => {
		const rank = (e.target as Element).closest<HTMLElement>('a[data-rank]')?.dataset.rank;
		return rank === undefined ? null : Number(rank);
	};
	const step = (rank: number) => (graph.trail.includes(rank) ? at(address) : extend(rank));
	function onTextClick(e: MouseEvent) {
		const rank = linked(e);
		if (rank === null || !graph.trail.includes(rank) || e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		touch(rank);
	}

	// --- The deck: every card shows its strip, and as many as fit are open — those touched last
	// (their strip, or their node in the graph) come first, a new step always counts as touched.
	// Which card is being carried, if any, belongs to the sorting further down, but the deck has to
	// know: while one is in hand the rest hold still, at the heights `stilled` took down for them.
	let dragging = $state<number | null>(null);
	let stilled: Map<number, number> | null = null;
	let recent = $state<number[]>([]);
	function touch(rank: number) {
		if (recent[0] !== rank) recent = [rank, ...recent.filter((r) => r !== rank)];
	}
	$effect(() => {
		const newest = graph.trail[graph.trail.length - 1];
		if (newest !== undefined) untrack(() => touch(newest));
	});
	let overDeck = false;
	$effect(() => {
		const rank = hovered;
		if (rank !== null && !overDeck && dragging === null && graph.trail.includes(rank)) {
			untrack(() => touch(rank));
		}
	});

	// Hovering a strip opens its card at once when the pointer arrives there slowly; a pointer
	// sweeping across the deck has to settle first, or every card on its way would open. Only real
	// movement counts: cards that slide under a resting pointer must not set off a chain reaction.
	let dwell: ReturnType<typeof setTimeout> | undefined;
	let lastSpot = '';
	// how fast the pointer moves, in px/ms — kept up across the whole page, so that a sweep is
	// already known as one when it reaches the deck
	let pace = 0;
	let lastMove: { x: number; y: number; t: number } | null = null;
	function onMove(e: PointerEvent) {
		if (lastMove && e.timeStamp > lastMove.t) {
			pace = Math.hypot(e.clientX - lastMove.x, e.clientY - lastMove.y) / (e.timeStamp - lastMove.t);
		}
		lastMove = { x: e.clientX, y: e.clientY, t: e.timeStamp };
	}
	function overStrip(e: PointerEvent, rank: number) {
		const spot = `${e.clientX},${e.clientY}`;
		if (spot === lastSpot || dragging !== null || e.pointerType !== 'mouse') return;
		lastSpot = spot;
		clearTimeout(dwell);
		if (pace < 0.4) touch(rank);
		else dwell = setTimeout(() => touch(rank), 60);
	}

	let deck = $state<HTMLElement>();
	let deckHeight = $state(0);
	const stripHeight = $state<Record<number, number>>({});
	const bodyHeight = $state<Record<number, number>>({});
	// below the graph instead of beside it, the deck is as tall as it likes: everything is open
	const stacked = new MediaQuery('(max-width: 56rem)');

	// per card: the strip, its border — and the fraction of a pixel that `offsetHeight` rounds away
	const strips = $derived(trail.reduce((sum, c) => sum + (stripHeight[c.rank] ?? 0) + 3, 0));
	const bodies = $derived(trail.reduce((sum, c) => sum + (bodyHeight[c.rank] ?? 0), 0));

	// The cards only tuck under one another once the column asks for it: as long as the whole deck
	// fits — every card open, a gap between them — they stand apart. Measured against the deck as it
	// would then be, so that spacing the cards out cannot take away the room it needs. Stacked below
	// the graph there is nothing to fit into, since the page scrolls, so they always stand apart.
	const GAP = 8;
	const gaps = $derived((trail.length - 1) * GAP);
	const spaced = $derived(stacked.current || (deckHeight > 0 && strips + bodies + gaps <= deckHeight));

	/**
	 * How tall each open card's body is; the others are closed. Cards open in full while there is
	 * room, and the next one takes what is left (and scrolls), so the column is used to the end.
	 */
	const open = $derived.by(() => {
		const priority = [
			...recent.filter((r) => graph.trail.includes(r)),
			...graph.trail.toReversed().filter((r) => !recent.includes(r))
		];
		let room = stacked.current ? Infinity : deckHeight - strips - (spaced ? gaps : 0);
		const heights = new Map<number, number>();
		for (const rank of priority) {
			// the first one opens in any case; after that, a sliver of a card is of no use
			const least = heights.size ? 56 : 96;
			if (room < least && heights.size) break;
			const given = Math.min(bodyHeight[rank] ?? 0, Math.max(room, least));
			heights.set(rank, given);
			room -= given;
		}
		// A card in hand holds the deck still: the heights are whatever they were when it was
		// picked up. Which cards fit would otherwise change with every place the carried one
		// takes, and the deck would heave under the finger. `stilled` has the carried card folded
		// out of it, so what is carried is a strip and the hole it leaves is a strip too.
		if (dragging !== null && stilled) return stilled;
		return heights;
	});

	// A long trail makes do with slimmer strips. Going by the number of cards rather than their
	// measured height, or slimming them would make room and undo itself.
	const STRIP = 47;
	const tight = $derived(!stacked.current && deckHeight > 0 && trail.length * STRIP + 96 > deckHeight);

	// how long a card takes to open or close
	const UNFOLD = 180;

	// If even those are too many, the deck scrolls — then the card just opened has to be in sight.
	$effect(() => {
		const rank = recent[0];
		if (stacked.current || rank === undefined) return;
		const settled = setTimeout(() => {
			deck?.querySelector(`li[data-rank="${rank}"]`)?.scrollIntoView({ block: 'nearest' });
		}, UNFOLD + 20);
		return () => clearTimeout(settled);
	});

	// --- Sorting by hand: grab a card by its grip, or move it with the arrow keys.
	let order = $state<number[]>([]);
	const cards = $derived.by(() => {
		// cards not sorted yet line up at the end, in trail order
		const place = (rank: number) => (order.includes(rank) ? order.indexOf(rank) : Infinity);
		return trail.toSorted((a, b) => place(a.rank) - place(b.rank));
	});

	// the export takes the cards in the order they are stacked in, and the trail for the way back
	const exportAt = $derived(`${resolve('/export')}?z=${cards.map((c) => c.rank).join(',')}&t=${writeTrail(address)}`);

	// the address holds the trail and everything it leaves out, so the link is the picture
	const share = new Share();

	function shift(rank: number, by: number) {
		const next = cards.map((c) => c.rank);
		const i = next.indexOf(rank);
		if (!next[i + by]) return;
		[next[i], next[i + by]] = [next[i + by], next[i]];
		order = next;
	}

	// how long the card takes to settle back into the deck once it is let go
	const LAND = 160;
	// how far past a place the card has to be carried before it gives that place up again
	const SLACK = 8;

	// a touch that has no cursor to watch wants telling by hand that the card is up, and again at
	// every place it passes. Silent wherever the browser has nothing to buzz with.
	function buzz(ms: number) {
		navigator.vibrate?.(ms);
	}

	function grab(e: PointerEvent, rank: number) {
		if (e.button !== 0) return;
		e.preventDefault();
		// the deck as it stands, less the card now in hand: everything above the card keeps its
		// height, so the place the card is lifted out of does not move, and the card does not jump
		stilled = new Map(open);
		stilled.delete(rank);
		dragging = rank;
		buzz(12);
		const card = (e.currentTarget as HTMLElement).closest('li') as HTMLElement;
		card.style.transition = 'none';
		// Where the deck lays a card out, which is not where it has it at this instant: a card that
		// has just given up its place is still animating out of it, and measuring that would hand
		// the carried card a neighbour sitting on top of it and set off a cascade. `offsetTop`
		// knows nothing of transforms, so it reads the deck as it will look once everything lands.
		const middle = (el?: Element) => {
			const li = el as HTMLElement | undefined;
			return li && li.offsetTop + li.offsetHeight / 2;
		};
		// `lift` is how far the card has been carried from the place the deck lays it in, and
		// `anchor` the pointer that means no lift at all. The finger moves the one exactly as much
		// as it moves the other. A swap gives the card a new place, so `anchor` moves by as much
		// as the place did and the card does not stir on the screen as the deck shuffles under it.
		// Taken here and good from here on: the card folds to its strip under a finger that is on
		// its strip already, and the still deck around it moves nothing out from under the pointer.
		let lift = 0;
		let anchor = e.clientY;
		let held = true;
		const slot = () => card.offsetTop;
		const carry = (y: number) => {
			// a move that had to wait for the deck can come in after the card is down again
			if (!held) return;
			lift = y - anchor;
			card.style.transform = `translateY(${lift}px)`;
		};
		// A swap has to wait for the deck to take it up before the card can be reckoned against its
		// new place. Moves that arrive in the meantime still carry the card along, but they are in
		// no position to judge a further swap: they would go by the deck as it was, and shuffle the
		// card a second time over the same few pixels.
		let settling = false;
		const move = async (ev: PointerEvent) => {
			if (settling) return carry(ev.clientY);
			const i = cards.findIndex((c) => c.rank === rank);
			// the carried card in those same coordinates: where the deck would lay it, plus its lift
			const top = card.offsetTop + lift;
			const bottom = top + card.offsetHeight;
			const [above, below] = [middle(deck!.children[i - 1]), middle(deck!.children[i + 1])];
			// The card itself changes places, not the finger: as soon as its lifted edge is past
			// the middle of a neighbour, that neighbour has room to slide by underneath. Taking a
			// place puts the card's edge exactly on the line it just crossed, so without SLACK to
			// hold it there the least wobble of the hand would send it back and forth.
			let by = 0;
			if (above !== undefined && top < above - SLACK) by = -1;
			else if (below !== undefined && bottom > below + SLACK) by = 1;
			if (by) {
				const was = slot();
				settling = true;
				shift(rank, by);
				buzz(6);
				await tick();
				anchor += slot() - was;
				settling = false;
			}
			carry(ev.clientY);
		};
		const drop = () => {
			held = false;
			removeEventListener('pointermove', move);
			removeEventListener('pointerup', drop);
			removeEventListener('pointercancel', drop);
			// let go, the card glides home rather than blinking there, and keeps its lift until it
			// has arrived — only then is the deck no longer being sorted
			card.style.transition = `transform ${LAND}ms ease-out`;
			card.style.transform = '';
			setTimeout(() => {
				card.style.transition = '';
				dragging = null;
			}, LAND);
		};
		// listened for before anything is awaited: a click quick enough to let go within the frame
		// must still find its `drop`, or the card would never be put down again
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
</script>

<svelte:window onpointermove={onMove} onpointerdown={outside} onkeydown={onKey} />

<svelte:head>
	<title>{trail.length ? `Graph um ${trail[0].char}` : 'Schriftzeichengraph'} – Guzi</title>
</svelte:head>

{#snippet detail()}
	<span class="settings">
		<button type="button" class="wide detail" class:on={settings} aria-expanded={settings} onclick={toggleSettings}
			>Detailliert filtern</button
		>
		{#if settings}
			<!-- pointing at a column lights up its node, and like the deck it opens no card by that -->
			<div
				class="panel"
				role="dialog"
				tabindex="-1"
				aria-label="Verbindungen"
				bind:this={panel}
				onpointerover={(e) => {
					overDeck = true;
					const rank = (e.target as Element).closest<HTMLElement>('[data-rank]')?.dataset.rank;
					hovered = rank === undefined ? null : Number(rank);
				}}
				onpointerleave={() => ((overDeck = false), (hovered = null))}
			>
				<div class="panel-head">
					<h2>Verbindungen</h2>
					<button type="button" class="shut" aria-label="Schließen" onclick={shut}>×</button>
				</div>
				<p class="how">
					Ein Klick auf ein Feld blendet die Verbindungen dieser Art an einem Zeichen aus oder wieder ein. Ein Klick auf
					eine Zeile oder ein Zeichen schaltet alle Felder darin.
				</p>
				<div class="sideways">
					<table>
						<thead>
							<tr>
								<td>
									<button
										type="button"
										class="reset"
										disabled={!filtered}
										title="Alle Verbindungen wieder einblenden"
										onclick={() => go(leave(graph.trail, FILTERS, false))}>Zurücksetzen</button
									>
								</td>
								{#each trail as c, i (c.rank)}
									<th scope="col" data-rank={c.rank}>
										<button
											type="button"
											class="col"
											class:out={columns[i]}
											lang="zh"
											aria-pressed={!columns[i]}
											title="Alle Verbindungen von {c.char} {columns[i] ? 'einblenden' : 'ausblenden'}"
											onclick={() => go(leave([c.rank], FILTERS, !columns[i]))}>{c.char}</button
										>
									</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#each rows as row (row.kind)}
								<tr class={row.kind}>
									<th scope="row">
										<button
											type="button"
											class="row"
											class:out={row.out}
											aria-pressed={!row.out}
											title="„{row.label}“ überall {row.out ? 'einblenden' : 'ausblenden'}"
											onclick={() => go(leave(graph.trail, [row.f], !row.out))}>{row.label}</button
										>
									</th>
									{#each row.cells as cell (cell.c.rank)}
										<td data-rank={cell.c.rank}>
											{#if cell.n}
												<button
													type="button"
													class="cell"
													class:out={cell.out}
													aria-pressed={!cell.out}
													aria-label="{row.label}, {cell.c.char}: {cell.n}"
													onclick={() => go(leave([cell.c.rank], [row.f], !cell.out))}>{cell.n}</button
												>
											{:else}
												<span class="none">·</span>
											{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		{/if}
	</span>
{/snippet}

<!-- The title belongs to the picture and stands in its column, so that the deck beside it begins
     at the top of the page rather than below the heading. -->
<div class="split">
	<div class="intro">
		<h1>Schriftzeichengraph</h1>
		<!-- how it works, said once under the title rather than floated over the picture -->
		<p class="lede">Ein Klick auf ein Zeichen klappt seine Nachbarn auf, ein zweiter klappt sie wieder zu.</p>
	</div>

	<div class="graph" bind:this={picture}>
		<RefGraph {graph} href={toggle} grows zoomable wheelPans={!stacked.current} bind:hovered bind:aspect />
		{#if !trail.length}
			<p class="hint">
				Kein Zeichen mehr im Graphen. Neue lassen sich über das Suchfeld oben hinzufügen, oder der Würfel wählt eines.
			</p>
		{/if}
	</div>

	<div class="column">
		<!-- what is typed joins through the search above, so this is the other way to a character -->
		<div class="add">
			<button
				type="button"
				class="wide roll"
				class:called={!trail.length}
				title="Zufälliges Zeichen hinzufügen"
				onclick={() => goto(extend(randomCharacter(guzi, trail, true).rank), { noScroll: true })}
			>
				<Dice /> Zufälliges Zeichen
			</button>
			{#if notice}<p class="notice" role="status">{notice}</p>{/if}
		</div>

		<ol
			class="deck"
			class:tight
			class:spaced
			style:--gap="{GAP}px"
			style:--unfold="{UNFOLD}ms"
			class:dragging={dragging !== null}
			aria-label="Pfad"
			bind:this={deck}
			bind:clientHeight={deckHeight}
		>
			{#each cards as c (c.rank)}
				{@const height = open.get(c.rank)}
				{@const bound = isBound(c)}
				{@const unlisted = isUnlisted(c)}
				{@const long = isLong(c) ? c : null}
				<!-- the cards make room for one another as they are re-sorted, all but the one being
				     carried: that one is placed by hand, and sits out the shuffle -->
				<li
					data-rank={c.rank}
					class:bound
					class:unlisted
					class:long
					class:open={height !== undefined}
					class:lit={hovered === c.rank}
					class:grabbed={dragging === c.rank}
					animate:flip={{ duration: dragging === c.rank ? 0 : 200 }}
					onpointerover={(e) => dragging === null && ((overDeck = true), (hovered = linked(e) ?? c.rank))}
					onpointerleave={() => dragging === null && ((overDeck = false), (hovered = null))}
				>
					<div
						class="strip"
						role="presentation"
						bind:offsetHeight={stripHeight[c.rank]}
						onpointermove={(e) => overStrip(e, c.rank)}
						onpointerleave={() => clearTimeout(dwell)}
					>
						<button
							type="button"
							class="grip"
							title="Ziehen zum Sortieren (oder ↑ ↓)"
							aria-label="{c.char} verschieben"
							onpointerdown={(e) => grab(e, c.rank)}
							onkeydown={(e) => onGripKey(e, c.rank)}
						>
							<svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true">
								{#each [2, 7, 12] as y (y)}
									<circle cx="1.5" cy={y} r="1.3" /><circle cx="6.5" cy={y} r="1.3" />
								{/each}
							</svg>
						</button>
						<!-- the header and the rank share a line, so that the rank sits on the baseline of
						     the glyph beside it rather than in the middle of the strip -->
						<div class="head">
							<!-- The whole header unfolds the card, on every card and by every means: hovering
							     it, focusing it, a tap, or the graph. The way to the entry is the rank at its
							     right edge alone, so that one press on the strip cannot mean two things. Not a
							     <button>, whose text cannot be selected and copied. -->
							<div
								role="button"
								tabindex="0"
								class="title"
								aria-expanded={height !== undefined}
								onclick={(e) => {
									touch(c.rank);
									// a tap leaves the focus where it was, and the card wants it: the arrow keys
									// and the cross beside it are then a step away, not a hunt down the deck
									e.currentTarget.focus();
								}}
								onkeydown={(e: KeyboardEvent) => {
									if (e.key !== 'Enter' && e.key !== ' ') return;
									e.preventDefault();
									touch(c.rank);
								}}
								onfocus={() => ((hovered = c.rank), touch(c.rank))}
								onblur={() => (hovered = null)}
							>
								<span class="step">{graph.trail.indexOf(c.rank) + 1}</span>
								{#if bound}
									<span class="glyph" lang="zh-Hans">{c.signifikum.forms.map((f) => f.glyph).join(' ')}</span>
								{:else}
									<span class="glyph"
										><span lang="zh-Hans">{c.char}</span>{#if c.traditional}<span class="trad" lang="zh-Hant"
												>({c.traditional})</span
											>{/if}</span
									>
								{/if}
								<span class="pinyin">{c.pinyin.join(' · ')}</span>
								<span class="gloss">{shortGloss(c) ?? ''}</span>
							</div>
							<!-- Only a listed character has a place in the frequency list, and only it has an
							     entry of its own: the rank is both, and the one link out of the strip. A long
							     form has neither, and names its entries at the foot of its card instead. -->
							{#if !bound && !unlisted && !long}
								<a
									class="nr"
									href={resolve('/zeichen/[id]', { id: String(c.rank) })}
									title="Häufigkeitsrang. Zum Eintrag."
									aria-label="Zum Eintrag Nr. {c.rank}"
									draggable="false">Nr. {c.rank}</a
								>
							{/if}
						</div>
						<a
							class="close"
							href={toggle(c.rank)}
							data-sveltekit-noscroll
							aria-label="{c.char} zuklappen"
							onclick={() => (hovered = null)}>×</a
						>
					</div>
					<!-- closed cards keep their body, clipped away: its height decides which cards fit -->
					<div
						class="clip"
						class:scroll={height !== undefined && height < (bodyHeight[c.rank] ?? 0)}
						style:height="{height ?? 0}px"
						inert={height === undefined}
					>
						<div class="body" bind:offsetHeight={bodyHeight[c.rank]}>
							<div
								role="presentation"
								data-sveltekit-noscroll
								onfocusin={(e) => (hovered = linked(e) ?? c.rank)}
								onfocusout={() => (hovered = null)}
								onclick={onTextClick}
							>
								{#if bound}
									<!-- Guder has no etymography of it to show — only what the part is -->
									<p class="note">
										{#if c.signifikum.named.length}
											Signifikum. Als eigenständiges Schriftzeichen
											{#each c.signifikum.named as g, i (i)}
												{@const own = guzi.byGlyph.get(g)}
												{#if own}<a
														class="glyph"
														lang="zh"
														href={step(own.rank)}
														data-rank={own.rank}
														data-etymography={own.rank}>{g}</a
													>{:else}<span class="glyph" lang="zh">{g}</span>{/if}{i < c.signifikum.named.length - 1
													? ' / '
													: '.'}
											{/each}
										{:else}
											Signifikum, nicht unter den {guzi.meta.count} häufigsten Schriftzeichen.
										{/if}
									</p>
								{:else if unlisted}
									{@const l = guzi.links.get(c.rank)!}
									<!-- a long form that has it stands for its entry -->
									{@const entries = l.partsIn.flatMap((r) => {
										const o = characterOf(guzi, r)!;
										return isLong(o) ? o.short.map((s) => s.rank) : [r];
									})}
									{@const uses = new Set([...entries, ...l.mentionsIn]).size}
									<p class="note">
										Nicht unter den {guzi.meta.count} häufigsten Schriftzeichen. Guder nennt es
										{uses === 1 ? 'in einem Eintrag' : `in ${uses} Einträgen`}.
									</p>
								{:else if long}
									<p class="note">
										Langzeichen zu
										{#each long.short as s, i (s.rank)}<a
												class="glyph"
												lang="zh"
												href={step(s.rank)}
												data-rank={s.rank}
												data-etymography={s.rank}>{s.char}</a
											>{i < long.short.length - 1 ? ' und ' : '.'}{/each}
									</p>
								{:else}
									<Prose {guzi} entry={c} href={(target) => step(target.rank)} />
								{/if}
							</div>
							{#if bound}
								<p class="tools">
									<a class="tool" href={guzi.signifikaSource}>Guders Liste der Signifika</a>
								</p>
							{:else if long}
								<!-- a long form has no rank of its own to link, so each of the entries it was
								     simplified to keeps its own button -->
								<p class="tools">
									{#each long.short as s (s.rank)}
										<a class="tool" href={resolve('/zeichen/[id]', { id: String(s.rank) })}>Eintrag Nr. {s.rank}</a>
									{/each}
								</p>
							{/if}
						</div>
					</div>
				</li>
			{/each}
		</ol>

		<!-- the switch for the loosest ties of the whole picture, and of every character added to it
		     later. Beside it stands the button to the matrix, where each kind at each character has
		     its own. -->
		{#if loose}
			{@const out = LOOSE.every((f) => shared.has(f))}
			{@const does = `${loose} ${out ? 'einblenden' : 'ausblenden'}`}
			<div class="pair joined">
				<!-- the pill carries its name, and what a click on it does is left to the labels -->
				<a
					class="wide standard"
					class:off={out}
					href={leave(graph.trail, LOOSE, !out)}
					data-sveltekit-noscroll
					title="{does}. {TITLE}"
					aria-label="Standardfilter: {does}">Standardfilter</a
				>
				{@render detail()}
			</div>
		{/if}
		<!-- the deck as it stands, assembled into one image to keep or share — and beside it the
		     picture itself, passed on as the link that draws it -->
		{#if trail.length}
			<div class="pair">
				<a class="wide" href={exportAt} data-sveltekit-noscroll>
					<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
						<path
							d="M8 1.6v7.2m0 0L5.2 6M8 8.8 10.8 6M2.4 10.4v2.4a1.6 1.6 0 0 0 1.6 1.6h8a1.6 1.6 0 0 0 1.6-1.6v-2.4"
						/>
					</svg>
					Schriftzeichen exportieren
				</a>
				<div class="joined">
					<button type="button" class="wide" onclick={() => share.link()}>
						<ShareIcon done={share.outcome === 'copied'} />
						<span role="status">
							{share.outcome === 'copied'
								? 'Link kopiert'
								: share.outcome === 'failed'
									? 'Kopieren nicht möglich'
									: 'Teilen'}
						</span>
					</button>
					<!-- a picture with no loose ties has no switch above to stand beside -->
					{#if !loose}{@render detail()}{/if}
				</div>
			</div>
		{/if}
	</div>
</div>

<style>
	/* the row gap of the split carries the space below the title. Its own name: the strip of a
	   card carries a head of its own, and the two are not to meet */
	.intro {
		grid-area: intro;
	}
	h1 {
		font-family: var(--font-prose);
		font-size: clamp(1.5rem, 1.1rem + 1.6vw, 2.1rem);
	}
	.lede {
		margin: 0.5rem 0 0;
		color: var(--muted);
	}

	/* the die across the column, as tall as the field that stood there, its pips in the accent */
	.roll {
		height: 2.25rem;
	}
	.roll :global(svg) {
		font-size: 1rem;
		color: var(--accent);
	}
	/* with no character in the picture, the way to a first one stands out */
	.roll.called,
	.roll.called:hover,
	.roll.called:focus-visible {
		color: var(--surface);
		background: var(--accent);
		border-color: var(--accent);
	}
	.roll.called :global(svg) {
		color: inherit;
	}

	.hint {
		position: absolute;
		/* clear of the zoom buttons in the corner: their inset, their width and a gap */
		inset: 0.6rem calc(0.6rem + 1.9rem + 0.9rem) auto 0.9rem;
		margin: 0;
		color: var(--muted);
		font-size: 0.9rem;
		pointer-events: none;
	}

	/* graph and deck share whatever the screen has left, so the page needs no scrolling */
	.split {
		flex: 1 0 24rem;
		/* not `auto`: a long deck must scroll in itself rather than stretch the page */
		min-height: 0;
		display: grid;
		/* the cards take a good share of the width, but never so much that the graph is cramped */
		grid-template-columns: minmax(0, 1fr) clamp(21rem, 40%, 28rem);
		grid-template-rows: auto minmax(0, 1fr);
		/* the title takes only the picture's column, and the deck runs beside both, from the top of
		   the page down to its foot */
		grid-template-areas:
			'intro deck'
			'picture deck';
		gap: 1rem;
	}
	.graph {
		grid-area: picture;
		position: relative;
		display: grid;
	}

	/* the field that adds to the deck, the cards, and under them what there is to do with the whole
	   deck at once. Only the cards stretch, so the field keeps its place at the top of the column */
	.column {
		grid-area: deck;
		min-height: 0;
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		grid-auto-rows: auto;
		gap: 0.5rem;
	}

	/* A deck of overlapping cards: all show their top strip, and as many as fit are open. */
	.deck {
		list-style: none;
		margin: 0;
		padding: 0;
		overflow: hidden auto;
	}
	.deck.dragging {
		user-select: none;
		cursor: grabbing;
	}
	li {
		position: relative;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: 0 -3px 8px rgb(0 0 0 / 0.08);
		transition:
			border-color 0.12s,
			margin-top 0.2s,
			padding-bottom 0.2s;
	}
	/* tucked over the card before, whose lower edge disappears beneath — the padding keeps the
	   text out of the overlap, so nothing of a card is hidden under the next */
	li + li {
		margin-top: calc(-1 * var(--radius));
	}
	li:not(:last-child) {
		padding-bottom: var(--radius);
	}
	/* while the deck has room, the cards need not overlap at all */
	.spaced li + li {
		margin-top: var(--gap);
	}
	.spaced li:not(:last-child) {
		padding-bottom: 0;
	}
	li.lit,
	li.grabbed {
		border-color: var(--accent);
	}
	/* off the deck and under the finger: the card sits above its neighbours, casts a longer
	   shadow than any of them, and paints over what it passes */
	li.grabbed {
		z-index: 1;
		background: var(--surface);
		box-shadow:
			0 2px 6px rgb(0 0 0 / 0.12),
			0 10px 24px rgb(0 0 0 / 0.18);
	}

	.strip {
		display: flex;
		align-items: center;
		padding: 0.45rem 0.6rem 0.45rem 0.3rem;
	}
	.strip button {
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		padding: 0;
	}
	.strip .grip {
		flex: none;
		align-self: stretch;
		padding: 0 0.6rem 0 0.5rem;
		cursor: grab;
		touch-action: none;
	}
	/* a thumb needs more of a handle than a cursor does, and the dots are small */
	@media (pointer: coarse) {
		.strip .grip {
			padding: 0 0.9rem;
		}
	}
	.grip svg {
		display: block;
		fill: var(--line);
		transition: fill 0.12s;
	}
	li:hover .grip svg,
	.grip:focus-visible svg {
		fill: var(--muted);
	}
	/* the dots take the accent the moment the card is picked up, so that a touch with no cursor
	   to go by still sees that it has hold of something */
	li.grabbed .grip svg {
		fill: var(--accent);
	}
	.dragging .grip {
		cursor: grabbing;
	}
	/* the strip centres what it holds, but these two belong on one baseline */
	.head {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
	}
	.title {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		text-align: left;
		color: inherit;
		text-decoration: none;
		cursor: pointer;
	}
	.step {
		align-self: center;
		flex: none;
		min-width: 1.35rem;
		border: 1.5px solid var(--accent);
		border-radius: 999px;
		color: var(--accent);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 1.2rem;
		text-align: center;
	}
	.glyph {
		font-size: 1.6rem;
		line-height: 1.2;
		white-space: nowrap;
	}
	/* the traditional form comes along quietly: the simplified one stays the headword */
	.trad {
		color: var(--muted);
		font-size: 0.75em;
	}
	.pinyin {
		color: var(--accent);
		white-space: nowrap;
	}
	.gloss {
		color: var(--muted);
		font-size: 0.9rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* The frequency rank keeps to the right edge of the header, where it is out of the way of the
	   glyph and the gloss but still in line with them. It is the way to the entry, and says so by
	   taking the accent under the pointer — no rule under it, which at this size would read as
	   part of the digits. Small type, so it takes the padding it grows for a thumb back out of
	   its margins: the box is a thumb's worth and nothing on the strip moves. */
	.nr {
		flex: none;
		padding: 0.35rem 0.3rem;
		margin: -0.35rem -0.3rem;
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		text-decoration: none;
	}
	.nr:hover,
	.nr:focus-visible {
		color: var(--accent);
	}
	.close {
		flex: none;
		/* a little more room on the side the rank is on, so the two do not crowd one another */
		padding: 0 0.35rem 0 0.6rem;
		color: var(--muted);
		font-size: 1.4rem;
		line-height: 1;
		text-decoration: none;
		/* The cross is set far larger than the rank beside it, and its ink sits high in the box the
		   strip centres — so the two do not read as being on one line. Measured against the digits
		   of the rank, the middle of the cross lands 0.146em above the middle of them: the nudge is
		   that distance, and nothing about the strip moves with it. */
		translate: 0 0.146em;
	}
	.close:hover {
		color: var(--accent);
	}
	/* a Signifikum from Guder's list or a glyph he only mentions — no entry of its own */
	li.bound,
	li.unlisted,
	li.long {
		background: var(--bg);
	}
	.note {
		margin: 0;
		color: var(--muted);
	}
	.note .glyph {
		color: var(--ink);
		font-size: 1.15em;
		text-decoration: underline dotted var(--accent);
		text-decoration-thickness: 1.5px;
		text-underline-offset: 0.28em;
	}
	.note a.glyph:hover {
		color: var(--accent);
		text-decoration-style: solid;
	}
	.note span.glyph {
		text-decoration: none;
	}
	.tight .strip {
		padding-block: 0.1rem;
	}
	.tight .glyph {
		font-size: 1.25rem;
	}

	.clip {
		overflow: hidden;
		/* fast off the mark: the card is under the pointer now, and wants to be read */
		transition: height var(--unfold) ease-out;
	}
	/* the card picked up folds to its strip at once: unfolding that over time would go on moving
	   the ground beneath it all the while, and the card is measured against that ground */
	.dragging .clip {
		transition: none;
	}
	.clip.scroll {
		overflow-y: auto;
	}
	.body {
		padding: 0.1rem 1.2rem 0.8rem;
	}
	.body :global(.prose) {
		font-size: 1rem;
		line-height: 1.65;
	}
	/* what can be done with this one card, kept to the foot of it */
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.8rem 0 0;
	}
	.tool {
		padding: 0.15rem 0.6rem;
		font-size: 0.8rem;
		color: var(--muted);
		text-decoration: none;
		border: 1px solid var(--line);
		border-radius: 999px;
	}
	.tool:hover,
	.tool:focus-visible {
		color: var(--accent);
		border-color: var(--accent);
	}

	/* slim: it sits above and below a column of cards and must not compete with them */
	.wide {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		padding: 0.3rem 0.7rem;
		font-size: 0.85rem;
		color: var(--muted);
		text-decoration: none;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 999px;
	}
	.wide svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	button.wide {
		font-family: inherit;
		line-height: inherit;
		cursor: pointer;
	}
	/* two pills on one line while it holds them, so the deck loses no more height to them */
	.pair {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.pair .wide {
		flex: 1 auto;
	}
	/* The button to the matrix belongs to the pill it stands beside and shares its line: where the
	   column is too narrow for both, a label wraps within its own pill rather than the button
	   dropping below, where it would sit at the wrong edge and be read as something of its own.
	   A column each, of one width, since the two labels measure differently and are not to show it. */
	.joined {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 0.5rem;
		min-width: 0;
	}
	.pair > .joined {
		flex: 1 auto;
	}
	.settings {
		position: relative;
		display: flex;
	}
	.detail {
		position: relative;
	}
	/* open, the button keeps the line of the pills around it and says so in its label alone, so that
	   it and the panel above make one quiet shape */
	.detail.on {
		color: var(--accent);
	}

	/* The matrix floats over the cards, its right edge on the column's. It grows to the left, over
	   the picture, as characters join, and scrolls sideways once that is not enough. */
	.panel {
		position: absolute;
		z-index: 30;
		right: 0;
		/* the button fills the box the tail is measured from, so only the tail's own length is left */
		bottom: calc(100% + 8px);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: max-content;
		min-width: min(19rem, 90vw);
		max-width: min(44rem, 90vw);
		padding: 0.8rem 1rem 1rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	/* A tail from the button up into the panel, both in the same colour while the matrix is open, so
	   that the two read as one shape. It hangs on the button rather than on the panel, whose middle
	   lies elsewhere: the outer triangle is the outline, the inner one the surface it encloses, a
	   pixel further up so that it also breaks the panel's own edge where the tail leaves it. It is
	   drawn over the panel, which the z-index of that one puts above the page. */
	.detail.on::before,
	.detail.on::after {
		content: '';
		position: absolute;
		z-index: 31;
		/* the offset is measured from the padding box, so the tail's own edge clears the button's */
		bottom: calc(100% + 1px);
		left: calc(50% - 8px);
		border: 8px solid transparent;
		border-bottom: 0;
		border-top-color: var(--line);
	}
	.detail.on::after {
		z-index: 32;
		bottom: calc(100% + 2px);
		border-top-color: var(--surface);
	}
	.panel-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.panel h2 {
		margin: 0;
		font-family: var(--font-prose);
		font-size: 1.05rem;
	}
	.shut {
		padding: 0 0.2rem;
		font: inherit;
		font-size: 1.4rem;
		line-height: 1;
		color: var(--muted);
		background: none;
		border: 0;
		cursor: pointer;
	}
	.shut:hover {
		color: var(--accent);
	}
	.how {
		/* the text must not be what makes the panel wide */
		width: 0;
		min-width: 100%;
		margin: 0.3rem 0 0.7rem;
		color: var(--muted);
		font-size: 0.8rem;
		line-height: 1.4;
	}
	/* The matrix grows sideways as characters join and scrolls there, but never up and down: the
	   kinds of tie are a fixed, short list, and the panel simply stands as tall as they are. The
	   padding takes in the quarter rem the table hangs out by, so that the sideways scroller finds
	   nothing above or below it to scroll to either. Its own name, or it would reach the cards of
	   the deck, whose half-open one scrolls as well. */
	.sideways {
		padding-block: 0.25rem;
		margin-block: -0.25rem;
		overflow-x: auto;
	}
	table {
		border-collapse: separate;
		border-spacing: 0.25rem;
		margin: -0.25rem;
	}
	th,
	td {
		padding: 0;
		font-weight: inherit;
		text-align: center;
	}
	/* the names of the rows stay in sight while the columns scroll */
	tbody th,
	thead td {
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--surface);
	}
	.panel table button {
		cursor: pointer;
	}
	/* A button brings a face of its own, so the matrix must be given the page's — but only the face:
	   the whole `font` would carry size, weight and line-height along with it and typeset every
	   field at body size. The glyph column stays out of it, and keeps the face `lang` gives it. */
	.panel table button:not([lang]) {
		font-family: inherit;
	}
	.col,
	.row {
		color: var(--ink);
		background: none;
		border: 0;
		border-radius: 6px;
	}
	.col {
		width: 2.1rem;
		padding: 0.1rem 0;
		font-size: 1.3rem;
		line-height: 1.3;
	}
	.row {
		display: block;
		width: 100%;
		/* room for "Signifikum &" on one line and "Phonetikum" on the next */
		max-width: 6.5rem;
		padding: 0.2rem 0.5rem 0.2rem 0.3rem;
		font-size: 0.8rem;
		line-height: 1.15;
		text-align: left;
	}
	/* The corner belongs to the matrix whole, as a name belongs to its row: it puts every field
	   back. It stays greyed rather than going away while there is nothing to put back, so that the
	   column of names keeps its width as fields are switched. */
	.reset {
		display: block;
		width: 100%;
		padding: 0.2rem 0.5rem 0.2rem 0.3rem;
		color: var(--muted);
		background: none;
		border: 0;
		border-radius: 6px;
		font-size: 0.8rem;
		line-height: 1.15;
		text-align: left;
	}
	.reset:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.col:hover,
	.row:hover,
	.reset:enabled:hover {
		color: var(--accent);
	}
	.col.out,
	.row.out {
		color: var(--muted);
		text-decoration: line-through;
	}
	.col.out {
		opacity: 0.55;
		text-decoration: none;
	}
	/* a field takes the colour its ties are drawn in */
	tr {
		--c: var(--accent);
	}
	tr.vereinfacht {
		--c: var(--ink);
	}
	tr.phonetikum {
		--c: var(--phon);
	}
	tr.komponente {
		--c: var(--comp);
	}
	tr.ref {
		--c: var(--muted);
	}
	tr.mention {
		--c: color-mix(in srgb, var(--muted) 65%, var(--surface));
	}
	.cell {
		display: block;
		width: 2.1rem;
		height: 2.1rem;
		padding: 0;
		font-size: 0.8rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--surface);
		background: var(--c);
		border: 1.5px solid var(--c);
		border-radius: 6px;
		transition:
			background-color 0.12s,
			color 0.12s;
	}
	/* switched off, only the outline of its colour is left */
	.cell.out {
		color: var(--muted);
		background: none;
	}
	tr.mention .cell.out {
		border-style: dashed;
		border-color: var(--muted);
	}
	.cell:hover {
		filter: brightness(1.15);
	}
	.cell:focus-visible,
	.col:focus-visible,
	.row:focus-visible,
	.reset:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.none {
		color: var(--muted);
		opacity: 0.5;
	}

	/* the die takes the line, and a word about what was typed into the search the line below */
	.add {
		display: grid;
	}
	.notice {
		margin: 0.3rem 0 0;
		padding-inline: 0.8rem;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.wide:hover,
	.wide:focus-visible,
	.wide:focus-within,
	.wide.off {
		color: var(--accent);
		border-color: var(--accent);
	}

	@media (max-width: 56rem) {
		/* one column: the title sits above the picture again, and the deck below it */
		.split {
			flex-basis: auto;
			grid-template-columns: 1fr;
			/* the picture holds a least height of its own, so a legend that wraps over several
			   lines has to push the row taller: at a fixed 24rem it would be drawn over */
			grid-template-rows: auto minmax(24rem, auto) auto;
			grid-template-areas:
				'intro'
				'picture'
				'deck';
		}
		/* too little room to float over the picture without covering it: the hint goes below */
		.graph {
			grid-template-rows: minmax(0, 1fr) auto;
		}
		.hint {
			position: static;
			margin-top: 0.4rem;
		}
		/* A sheet at the foot of the screen: the page scrolls on behind it, so the picture can be
		   brought into sight above it and watched while the fields are switched. */
		.settings {
			position: static;
		}
		.panel {
			position: fixed;
			inset: auto 0 0;
			width: auto;
			max-width: none;
			padding-bottom: calc(1rem + env(safe-area-inset-bottom));
			border-width: 1px 0 0;
			border-radius: var(--radius) var(--radius) 0 0;
			box-shadow: 0 -4px 14px rgb(0 0 0 / 0.12);
		}
		/* the sheet stands at the foot of the screen, far from the button, so it grows no tail */
		.detail.on::before,
		.detail.on::after {
			content: none;
		}
	}
</style>
