/** A hand-grown part of the cross-reference network, with a static force layout. */
import {
	forceCollide,
	forceLink,
	forceManyBody,
	forceSimulation,
	forceX,
	forceY,
	type SimulationLinkDatum,
	type SimulationNodeDatum
} from 'd3-force';
import { characterOf, lookupNode, type Character, type Form, type Guzi, type PartKind } from './data';

/** Why two characters are tied — from the most telling to the least. */
export type EdgeKind = PartKind | 'vereinfacht' | 'ref' | 'mention';

/**
 * What a character can leave out of the picture: the roles a tie can have, each named by its
 * letter in `?z=`. What a form became or was before (`l`, for Langform), the Signifikum (`s`),
 * the Phonetikum (`p`), the bare components (`k`), the `Nr.X` references (`v`) and the glyphs
 * that merely turn up in a text (`e`). A letter goes by the role alone, whichever of the two the
 * tie points at.
 */
export type Filter = 'l' | 's' | 'p' | 'k' | 'v' | 'e';

/**
 * The letters that cover each kind of tie, in the order of the legend. Every kind answers to one,
 * except the part that is Signifikum and Phonetikum at once: it has no letter of its own but
 * plays both roles, and a character loses it only once it leaves out both. Such a part is half
 * the one and half the other, and a reader who asks to see the Signifika still means it.
 */
export const LETTERS: Record<EdgeKind, Filter[]> = {
	vereinfacht: ['l'],
	beides: ['s', 'p'],
	signifikum: ['s'],
	phonetikum: ['p'],
	komponente: ['k'],
	ref: ['v'],
	mention: ['e']
};

/** The letters in the order an address spells them, so that one picture is always the same link. */
export const FILTERS: Filter[] = [...new Set(Object.values(LETTERS).flat())];

/** What each expanded character leaves out. */
export type Filters = ReadonlyMap<number, ReadonlySet<Filter>>;

const NONE: ReadonlySet<Filter> = new Set();

export interface GraphNode extends SimulationNodeDatum {
	c: Character;
	/** Position in the trail (from 1) if the node is expanded, i.e. its neighbours are shown. */
	step: number | null;
	x: number;
	y: number;
}

export interface GraphEdge extends SimulationLinkDatum<GraphNode> {
	source: GraphNode;
	target: GraphNode;
	kind: EdgeKind;
	/** Where a part is to be seen: in the character as printed, or only in an older or other form. */
	form?: Form;
	/** Where a part sits in the glyph it helps to build, from its middle: see `placeOf`. */
	place?: Place;
}

export interface Graph {
	nodes: GraphNode[];
	edges: GraphEdge[];
	/** The expanded characters, in the order of their expansion. */
	trail: number[];
	/** Width over height of the box the layout was made for; unset while the nodes are not placed yet. */
	aspect?: number;
	/** The numbers the layout was made with. */
	params: LayoutParams;
}

export interface GraphOptions {
	/**
	 * Also bring in the entries that merely mention an expanded character, and draw those
	 * mentions. True where unset.
	 */
	mentionsIn?: boolean;
	/**
	 * Also bring in the parts of the parts, and theirs, down to the last one. View Z shows one
	 * character that way; the trail of view G does not, so no letter of `?z=` asks for it.
	 */
	unfold?: boolean;
	/**
	 * Width over height of the box the picture is shown in; the layout spreads out to match it.
	 * Until the box is measured there is none, and the nodes are left unplaced.
	 */
	aspect?: number;
	/** The numbers to lay the picture out with — `DEFAULT` where unset. */
	params?: LayoutParams;
}

/** A spring: the length it pulls towards, and how hard. */
export interface Spring {
	distance: number;
	strength: number;
}

/**
 * Every number of the layout, so that each view can have its own picture — and a search can try
 * out others (see `scripts/layout/`).
 */
export interface LayoutParams {
	/** The springs by tier, from the closest tie to the loosest: see `TIERS`. */
	springs: [Spring, Spring, Spring, Spring, Spring];
	/** The legs of the trail, the edges between two expanded nodes — of the edge's own strength where it is null. */
	leg: { distance: number; strength: number | null };
	/** Hubs pull with the sum of their springs: each spring is weakened by the degree of its busier end to this power. */
	hub: number;
	charge: { strength: number; distanceMax: number };
	/** Radius of the collision force, half the least distance between two centres. */
	collide: number;
	/** The pull to the middle: `x` is weakened, `y` strengthened by (aspect / tuned)^aspect. */
	centre: { x: number; y: number; aspect: number };
	/**
	 * The ring the newcomers are held to: its strength, room per node, least radius, how far it is
	 * drawn out by (aspect / tuned)^stretch, and how much flatter the first ring starts out.
	 */
	ring: { strength: number; room: number; least: number; stretch: number; flatten: number };
	/** Newcomers of a later step start out on an arc around their origin, its angle in multiples of π. */
	fan: { radius: number; angle: number };
	ticks: number;
	/** Alpha of the first step, of a later one, and of a graph thinned out (dead ends pruned, mentions hushed). */
	heat: { first: number; later: number; prune: number };
	/** Pulls the two simplifications of a ladder (see `ladders`) towards the same vector. */
	ladder: number;
	/** Pulls every simplification towards pointing left to right, the length of a first-tier spring. */
	direction: number;
	/** Pushes nodes off the edges they are no end of, closer than the node's radius plus `margin`, from tick `from` on. */
	clearance: { strength: number; margin: number; from: number };
	/** Seed the nodes of a ladder next to each other, its simplifications pointing the same way. */
	seedLadders: boolean;
	/**
	 * Pulls every part of the character, and every part of those, towards the side of the whole it
	 * sits on in the glyph (see `placeOf`), the length of its spring away. The parts of a whole the
	 * character is a part of are left alone: 女 does not drag every character it is in to its right.
	 */
	placement: number;
}

/** The tier of the spring of each kind of edge — the closer the tie, the lower. */
export const TIERS: Record<EdgeKind, number> = {
	vereinfacht: 0,
	beides: 1,
	signifikum: 1,
	phonetikum: 1,
	komponente: 2,
	ref: 3,
	mention: 4
};

/** The layout as first tuned by eye, for both views. */
export const DEFAULT: LayoutParams = {
	springs: [
		{ distance: 80, strength: 0.6 },
		{ distance: 80, strength: 0.6 },
		{ distance: 80, strength: 0.6 },
		{ distance: 90, strength: 0.5 },
		{ distance: 110, strength: 0.25 }
	],
	leg: { distance: 180, strength: null },
	hub: 0,
	charge: { strength: -380, distanceMax: Infinity },
	collide: 34,
	centre: { x: 0.03, y: 0.07, aspect: 0.675 },
	ring: { strength: 0.3, room: 60, least: 90, stretch: 0.3, flatten: 0.6 },
	fan: { radius: 90, angle: 1.5 },
	ticks: 300,
	heat: { first: 1, later: 0.5, prune: 1 },
	ladder: 0,
	direction: 0,
	clearance: { strength: 0, margin: 0, from: 0 },
	seedLadders: false,
	placement: 0
};

/**
 * The layout of a single character, as `/zeichen/[id]` shows it: found by the search of
 * `scripts/layout/` (variant direction+seeding+clearance, second restart of the refinement, see
 * `scripts/layout/results/`), and rounded. Over all characters J falls from 3.56 to 1.66, and the
 * small graphs with an edge over a node from 26 % to 2 %, for 1.4 times the ticks' work.
 *
 * `placement` was added by hand afterwards, so that the parts lie round the character as they do
 * in the glyph: 0.25 takes the measure of `scripts/layout/` from 0.51 to 0.07, a part within some
 * 30° of its side, for twice the discordance in the hierarchy (see `PLAN_GRAPH_OPTIMIZATION.md`).
 */
export const ZEICHEN: LayoutParams = {
	springs: [
		{ distance: 63, strength: 0.76 },
		{ distance: 69, strength: 0.71 },
		{ distance: 81, strength: 0.55 },
		{ distance: 112, strength: 0.5 },
		{ distance: 119, strength: 0.28 }
	],
	leg: { distance: 180, strength: null },
	hub: 0.43,
	charge: { strength: -520, distanceMax: 1300 },
	collide: 24,
	centre: { x: 0.0046, y: 0.05, aspect: 1.05 },
	ring: { strength: 0.045, room: 65, least: 60, stretch: 0.3, flatten: 0.6 },
	fan: { radius: 90, angle: 1.5 },
	ticks: 410,
	heat: { first: 0.92, later: 0.5, prune: 1 },
	ladder: 0,
	direction: 0.9,
	clearance: { strength: 3, margin: 23.5, from: 92 },
	seedLadders: true,
	placement: 0.25
};

/**
 * The layout of a trail, as `/graph` shows it. `DEFAULT` was tuned by eye on trails of five in a
 * box of 560 by 300, and it leaves a long trail far too much room: the repulsion reaches across
 * the whole plane, so the picture swells with every node while the pull to the middle stays put,
 * and what the reader gets is a handful of glyphs adrift in white space. Two numbers answer for
 * nearly all of it — the reach of the repulsion, and the pull to the middle.
 *
 * Holding the repulsion to 1200 units stops a node from being pushed by the whole picture, and
 * the firmer centre gathers what the reach lets go — above all the islands a sifted picture falls
 * into, which nothing else pulls together. On a nine-step picture with the Erwähnungen left out,
 * a node goes from a radius of 10 to 16 CSS pixels on a laptop, and from 7 to 10 on a tablet.
 *
 * The cost is crowding: pack the picture and edges pass closer to nodes. Over the panel J rises
 * from 5.99 to 6.47 — legibility falls from 0.140 to 0.048, while edges over nodes rise from
 * 0.491 to 0.558 and crossings from 0.488 to 0.568. That trade is deliberate: a legible glyph is
 * what the reader came for. Found by hand against the measures of `scripts/layout/`, not by the
 * search of `PLAN_GRAPH_OPTIMIZATION.md`, which view G is still owed.
 */
export const GRAPH: LayoutParams = {
	...DEFAULT,
	charge: { strength: -380, distanceMax: 1200 },
	centre: { x: 0.08, y: 0.2, aspect: 0.675 }
};

/**
 * An aspect ratio rounded to one of a few steps, within reason: every step costs a layout of its
 * own, and a window dragged wider by a pixel should not set the picture moving.
 */
export function aspectStep(aspect: number): number {
	const a = Math.min(Math.max(aspect, 0.5), 3);
	return Math.round(1.25 ** Math.round(Math.log(a) / Math.log(1.25)) * 100) / 100;
}

/** The aspect ratio the layout was first tuned for, a box of 560 by 300. */
const TUNED = aspectStep(560 / 300);

/** The radius of a node as `RefGraph` draws it, in layout units. */
const R = 22;

/** Which way a part lies from the middle of its whole, as a unit vector, x to the right and y down. */
export interface Place {
	x: number;
	y: number;
}

/** A box in the square of a glyph, `[x0, y0, x1, y1]`, from 0 to 1 and y down. */
type Square = [number, number, number, number];

/**
 * Where each part under an IDS operator lies in the box of its whole. The frames of ⿸ and its kin
 * are drawn where their strokes are thickest, 广 in the corner and not round the whole glyph; the
 * part inside sits away from that corner. A part of ⿴ or ⿻ fills the whole and points nowhere.
 */
const SPLITS: Record<string, Square[]> = {
	'⿰': [
		[0, 0, 0.5, 1],
		[0.5, 0, 1, 1]
	],
	'⿱': [
		[0, 0, 1, 0.5],
		[0, 0.5, 1, 1]
	],
	'⿲': [
		[0, 0, 1 / 3, 1],
		[1 / 3, 0, 2 / 3, 1],
		[2 / 3, 0, 1, 1]
	],
	'⿳': [
		[0, 0, 1, 1 / 3],
		[0, 1 / 3, 1, 2 / 3],
		[0, 2 / 3, 1, 1]
	],
	'⿴': [
		[0, 0, 1, 1],
		[0.25, 0.25, 0.75, 0.75]
	],
	'⿵': [
		[0, 0, 1, 0.5],
		[0.2, 0.35, 0.8, 1]
	],
	'⿶': [
		[0, 0.5, 1, 1],
		[0.2, 0, 0.8, 0.65]
	],
	'⿷': [
		[0, 0, 0.5, 1],
		[0.35, 0.2, 1, 0.8]
	],
	'⿼': [
		[0.5, 0, 1, 1],
		[0, 0.2, 0.65, 0.8]
	],
	'⿸': [
		[0, 0, 0.6, 0.6],
		[0.3, 0.3, 1, 1]
	],
	'⿹': [
		[0.4, 0, 1, 0.6],
		[0, 0.3, 0.7, 1]
	],
	'⿺': [
		[0, 0.4, 0.6, 1],
		[0.3, 0, 1, 0.7]
	],
	'⿽': [
		[0.4, 0.4, 1, 1],
		[0, 0, 0.7, 0.7]
	]
};

/** Below this far from the middle, in the square of the glyph, a part points nowhere. */
const OFF_CENTRE = 0.1;

/**
 * Which way the part of an IDS slot lies from the middle of its whole: `⿱0⿰0`, the left of the
 * top, is up and to the left. A part found in several places (品's 口) lies where they are on
 * average. None where it lies about the middle, or where the slot is not known.
 */
export function placeOf(slot: string[] | null): Place | undefined {
	if (!slot?.length) return undefined;
	let [x, y] = [0, 0];
	for (const path of slot) {
		let [x0, y0, x1, y1]: Square = [0, 0, 1, 1];
		for (const [, op, i] of path.matchAll(/(\D)(\d+)/gu)) {
			const [a, b, c, d] = SPLITS[op]?.[Number(i)] ?? [0, 0, 1, 1];
			const [w, h] = [x1 - x0, y1 - y0];
			[x0, y0, x1, y1] = [x0 + a * w, y0 + b * h, x0 + c * w, y0 + d * h];
		}
		x += (x0 + x1) / 2 - 0.5;
		y += (y0 + y1) / 2 - 0.5;
	}
	const off = Math.hypot(x, y) / slot.length;
	return off < OFF_CENTRE ? undefined : { x: x / slot.length / off, y: y / slot.length / off };
}

const cache = new WeakMap<Guzi, WeakMap<LayoutParams, Map<string, Graph>>>();

/**
 * The graph grown by expanding the characters of `trail` one after the other: each step adds the
 * direct neighbours of a character. Every step builds on the layout of the one before, so the
 * picture stays put while it grows — and is still a pure function of the trail, which lets it
 * live in the URL. An empty trail is an empty picture.
 */
export function explore(guzi: Guzi, trail: number[], opts: GraphOptions): Graph {
	const params = opts.params ?? DEFAULT;
	if (!cache.has(guzi)) cache.set(guzi, new WeakMap());
	const presets = cache.get(guzi)!;
	if (!presets.has(params)) presets.set(params, new Map());
	const graphs = presets.get(params)!;
	const aspect = opts.aspect && aspectStep(opts.aspect);
	const key = `${opts.mentionsIn ?? true}/${!!opts.unfold}/${aspect}/${trail.join()}`;
	if (!graphs.has(key) && !trail.length) graphs.set(key, { nodes: [], edges: [], trail: [], aspect, params });
	if (!graphs.has(key)) {
		const before = trail.length > 1 ? explore(guzi, trail.slice(0, -1), opts) : null;
		graphs.set(key, expand(guzi, before, trail[trail.length - 1], { ...opts, aspect, params }));
	}
	return graphs.get(key)!;
}

/** The characters that expanding `rank` brings into the picture, in the order they come in. */
export function neighbours(
	guzi: Guzi,
	rank: number,
	{ mentionsIn = true, unfold = false }: Pick<GraphOptions, 'mentionsIn' | 'unfold'>
): Set<number> {
	const l = guzi.links.get(rank)!;
	// What a character is built from, and what it is a part of, comes first: those ties are
	// the telling ones. Before them its long form, with the parts that form has, so the two can
	// be seen side by side.
	const parts = (of: number) => guzi.links.get(of)!.parts.map((p) => p.rank);
	const long = [...l.simplifiedFrom, ...l.simplifiedFrom.flatMap(parts), ...l.simplified];
	const named = [...long, ...parts(rank), ...l.partsIn, ...l.refs, ...l.refsIn];
	const all = new Set([...named, ...l.mentions, ...(mentionsIn ? l.mentionsIn : [])]);
	if (unfold) {
		// the parts of the parts, breadth first, so each comes in after what it helps to build
		const queue = [...parts(rank), ...l.simplifiedFrom.flatMap(parts)];
		const seen = new Set([rank, ...queue]);
		for (let i = 0; i < queue.length; i++) {
			for (const p of parts(queue[i])) {
				if (seen.has(p)) continue;
				seen.add(p);
				queue.push(p);
				all.add(p);
			}
		}
	}
	all.delete(rank);
	return all;
}

function expand(guzi: Guzi, before: Graph | null, rank: number, opts: GraphOptions & { params: LayoutParams }): Graph {
	const known = before?.nodes.find((n) => n.c.rank === rank);
	if (known && known.step !== null) return before!;

	// fresh copies: the simulation mutates its nodes, and `before` stays cached
	const nodeOf = new Map<number, GraphNode>();
	for (const n of before?.nodes ?? []) {
		const copy: GraphNode = { c: n.c, step: n.step, x: n.x, y: n.y };
		// expanded nodes are the skeleton of the picture and stay where they are
		if (n.step !== null) [copy.fx, copy.fy] = [n.x, n.y];
		nodeOf.set(n.c.rank, copy);
	}
	const trail = [...(before?.trail ?? []), rank];
	let origin = nodeOf.get(rank);
	if (!origin) {
		origin = { c: characterOf(guzi, rank)!, step: null, x: 0, y: 0 };
		if (before) {
			// Not shown so far — the step that once led here was folded up again. It stays all the
			// same and starts out beside the rest; its links pull it to where it belongs.
			origin.x = Math.max(...before.nodes.map((n) => n.x)) + 200;
		} else {
			[origin.fx, origin.fy] = [0, 0];
		}
		nodeOf.set(rank, origin);
	}
	origin.step = trail.length;

	const added: GraphNode[] = [];
	for (const r of neighbours(guzi, rank, opts)) {
		if (nodeOf.has(r)) continue;
		const node: GraphNode = { c: characterOf(guzi, r)!, step: null, x: 0, y: 0 };
		nodeOf.set(r, node);
		added.push(node);
	}

	// One edge per pair, and always the closest tie the two have: the role a character plays in
	// another beats a bare `Nr.X`, which beats a glyph that merely turns up in the prose. A
	// mention is dropped once the pair is tied at all (typically the same relation, seen from the
	// other entry), and so is a second `Nr.X` pointing back the way it came.
	const edges: GraphEdge[] = [];
	const pair = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
	const built = new Set<string>();
	const tied = new Set<string>();
	/** Where the part edge of a pair sits in `edges`, so that a closer one can take its place. */
	const part = new Map<string, number>();
	/** How telling a part is: its tier, and within a tier the form the character is printed in. */
	const closeness = (kind: EdgeKind, form?: Form) => TIERS[kind] * 2 + (form === 'heute' ? 0 : 1);
	for (const [r, target] of nodeOf) {
		const l = guzi.links.get(r)!;
		for (const { rank: t, kind, form, slot } of l.parts) {
			const source = nodeOf.get(t);
			if (!source) continue;
			// a part only to be seen in the long form goes there, where that form is in the picture
			const long = l.simplifiedFrom.some((f) => nodeOf.has(f) && guzi.links.get(f)!.parts.some((p) => p.rank === t));
			if (form === 'traditionell' && long) continue;
			// Each of the two can be a part of the other: 岩 is the Phonetikum of 严, and 严 is a
			// part of 巖, the long form of 岩. That is one line, drawn for the closer of the two.
			const key = pair(r, t);
			const had = part.get(key);
			if (had !== undefined && closeness(edges[had].kind, edges[had].form) <= closeness(kind, form)) continue;
			// against the grain of the other edges: the part points at what it helps to build
			const edge: GraphEdge = { source, target, kind, form, place: placeOf(slot) };
			if (had === undefined) part.set(key, edges.push(edge) - 1);
			else edges[had] = edge;
			built.add(key);
			tied.add(key);
		}
	}
	// the older form points at what it became, as a part does at what it builds
	for (const [r, source] of nodeOf) {
		for (const t of guzi.links.get(r)!.simplified) {
			const target = nodeOf.get(t);
			if (!target || built.has(pair(r, t))) continue;
			edges.push({ source, target, kind: 'vereinfacht' });
			built.add(pair(r, t));
			tied.add(pair(r, t));
		}
	}
	// a part simplified only within a whole, where that whole is seen being simplified as well
	const shown = (whole: number) => nodeOf.has(whole) && guzi.links.get(whole)!.simplified.some((s) => nodeOf.has(s));
	for (const [r, source] of nodeOf) {
		for (const { rank: t, whole } of guzi.links.get(r)!.simplifiedWithin) {
			const target = nodeOf.get(t);
			if (!target || built.has(pair(r, t)) || !shown(whole)) continue;
			edges.push({ source, target, kind: 'vereinfacht' });
			built.add(pair(r, t));
			tied.add(pair(r, t));
		}
	}
	for (const [r, source] of nodeOf) {
		for (const t of guzi.links.get(r)!.refs) {
			const target = nodeOf.get(t);
			// the role the two play for each other says it already, and says it better — and where
			// each entry points at the other with `Nr.X`, the one line is already drawn
			if (!target || tied.has(pair(r, t))) continue;
			edges.push({ source, target, kind: 'ref' });
			tied.add(pair(r, t));
		}
	}
	for (const [r, source] of nodeOf) {
		for (const t of guzi.links.get(r)!.mentions) {
			const target = nodeOf.get(t);
			if (!target || tied.has(pair(r, t))) continue;
			// what merely mentions an expanded character may be left for the page to list
			if (target.step !== null && opts.mentionsIn === false) continue;
			edges.push({ source, target, kind: 'mention' });
			// two entries naming each other are one mention, not two
			tied.add(pair(r, t));
		}
	}

	const nodes = [...nodeOf.values()];
	const { aspect, params } = opts;
	if (aspect) {
		const first = before === null;
		layout(nodes, edges, origin, added, aspect, params, first, first ? params.heat.first : params.heat.later);
	}
	return { nodes, edges, trail, aspect, params };
}

/** The neighbours of `rank` that are tied to nothing else in the picture, and not expanded either. */
export function deadEnds(graph: Graph, rank: number): number[] {
	const others = new Map<number, Set<number>>();
	for (const { source: s, target: t } of graph.edges) {
		const [a, b] = [s.c.rank, t.c.rank];
		others.set(a, (others.get(a) ?? new Set()).add(b));
		others.set(b, (others.get(b) ?? new Set()).add(a));
	}
	return graph.nodes
		.filter((n) => n.step === null && others.get(n.c.rank)?.size === 1 && others.get(n.c.rank)!.has(rank))
		.map((n) => n.c.rank);
}

const thinned = new WeakMap<Graph, Map<string, Graph>>();

/**
 * The graph with only the nodes and edges it keeps, under `key`. The rest settles afresh into the
 * room the others leave — all but the first character, which holds the picture in place.
 */
function thin(
	graph: Graph,
	key: string,
	keepNode: (n: GraphNode) => boolean,
	keepEdge: (e: GraphEdge) => boolean
): Graph {
	if (!thinned.has(graph)) thinned.set(graph, new Map());
	const graphs = thinned.get(graph)!;
	if (!graphs.has(key)) {
		// fresh copies again: `graph` stays cached as it is
		const nodeOf = new Map<number, GraphNode>();
		for (const n of graph.nodes) {
			if (!keepNode(n)) continue;
			const copy: GraphNode = { c: n.c, step: n.step, x: n.x, y: n.y };
			if (n.c.rank === graph.trail[0]) [copy.fx, copy.fy] = [n.x, n.y];
			nodeOf.set(n.c.rank, copy);
		}
		const edges = graph.edges
			.filter((e) => nodeOf.has(e.source.c.rank) && nodeOf.has(e.target.c.rank) && keepEdge(e))
			.map((e) => ({ ...e, source: nodeOf.get(e.source.c.rank)!, target: nodeOf.get(e.target.c.rank)! }));
		const nodes = [...nodeOf.values()];
		const newest = nodeOf.get(graph.trail[graph.trail.length - 1])!;
		if (graph.aspect) layout(nodes, edges, newest, [], graph.aspect, graph.params, false, graph.params.heat.prune);
		graphs.set(key, { ...graph, nodes, edges });
	}
	return graphs.get(key)!;
}

/** The graph without the dead ends of the given characters. */
export function prune(graph: Graph, ranks: number[]): Graph {
	const gone = new Set(ranks.flatMap((r) => deadEnds(graph, r)));
	if (gone.size === 0) return graph;
	const key = `prune/${[...gone].sort((a, b) => a - b).join()}`;
	return thin(
		graph,
		key,
		(n) => !gone.has(n.c.rank),
		() => true
	);
}

/**
 * What is left of the picture once every character's letters are honoured. A letter takes away
 * the ties of the character that carries it, and nobody else's: a tie of an expanded character
 * goes when it, or an expanded character at the other end, leaves its kind out. The others stay
 * for as long as an expanded character brings them in: by a tie of its own that stays, or by way
 * of a long form, which comes with its parts and with what it became so that the two can be seen
 * side by side. A tie between two of those stays as long as both of them do, whatever its kind:
 * it is not the expanded character's to hide, and hiding it was what made one letter at one
 * character empty the whole picture of a kind of tie.
 */
function sifted(guzi: Guzi, graph: Graph, filters: Filters) {
	const of = (n: GraphNode) => (n.step === null ? NONE : (filters.get(n.c.rank) ?? NONE));
	// every letter of the kind, not any: the part that is Signifikum and Phonetikum at once stays
	// while either role is still asked for, and goes only where both are left out
	const out = (n: GraphNode, e: GraphEdge) => LETTERS[e.kind].every((f) => of(n).has(f));
	const gone = (e: GraphEdge) => out(e.source, e) || out(e.target, e);
	const brought = new Map<GraphNode, Set<GraphNode>>();
	for (const n of graph.nodes) if (n.step !== null) brought.set(n, new Set());
	for (const e of graph.edges) {
		if (gone(e)) continue;
		brought.get(e.source)?.add(e.target);
		brought.get(e.target)?.add(e.source);
	}
	for (const [r, near] of brought) {
		const l = guzi.links.get(r.c.rank)!;
		const [long, wholes, first] = [new Set(l.simplifiedFrom), new Set(l.partsIn), new Set(near)];
		for (const e of graph.edges) {
			if (gone(e) || out(r, e)) continue;
			// the part points at what it helps to build, the older form at what it became
			const [from, to] = [e.source, e.target];
			if (isPart(e) && long.has(to.c.rank) && first.has(to)) near.add(from);
			// a part only to be seen in a long form is tied to that one, which comes with what it became
			if (e.kind === 'vereinfacht' && wholes.has(to.c.rank) && first.has(from)) near.add(to);
		}
	}
	const kept = new Set(brought.keys());
	for (const near of brought.values()) for (const n of near) kept.add(n);
	const node = (n: GraphNode) => kept.has(n);
	// Two characters that both stay keep the tie between them: only an expanded end can hide one.
	// `thin` draws an edge only where both its ends are kept, so nothing else is needed here.
	const edge = (e: GraphEdge) => !gone(e);
	return { node, edge };
}

/** The letters of a set, in the order `FILTERS` lays down. */
const letters = (filters: ReadonlySet<Filter> | undefined) => FILTERS.filter((f) => filters?.has(f)).join('');

const counted = new WeakMap<Graph, Map<string, number>>();

/**
 * How many ties of its kind the picture loses where the given characters leave `filter` out, and
 * nobody anything else. Counted in the picture with everything in it, so that the count holds
 * still while they are out. A character that leaves with them may take a tie of another kind
 * along, and that one is not counted: it is not an Erwähnung, or a Verweis.
 */
export function ties(guzi: Guzi, graph: Graph, filter: Filter, ranks: number[]): number {
	if (!counted.has(graph)) counted.set(graph, new Map());
	const counts = counted.get(graph)!;
	const key = `${filter}/${ranks.join()}`;
	if (!counts.has(key)) {
		const one: ReadonlySet<Filter> = new Set([filter]);
		const { node, edge } = sifted(guzi, graph, new Map(ranks.map((r) => [r, one])));
		const lost = (e: GraphEdge) => LETTERS[e.kind].includes(filter) && !(node(e.source) && node(e.target) && edge(e));
		counts.set(key, graph.edges.filter(lost).length);
	}
	return counts.get(key)!;
}

/** The graph with every character's letters honoured (see `sifted`). */
export function sift(guzi: Guzi, graph: Graph, filters: Filters): Graph {
	if (graph.trail.every((r) => !filters.get(r)?.size)) return graph;
	const key = graph.trail.map((r) => `${r}${letters(filters.get(r))}`).join();
	const { node, edge } = sifted(guzi, graph, filters);
	return thin(graph, `sift/${key}`, node, edge);
}

/** What an address asks for: the characters to expand, in order, and what each of them leaves out. */
export interface Address {
	trail: number[];
	/** Per character, the letters it leaves out. */
	filters: Map<number, Set<Filter>>;
}

/**
 * The address `?z=` spells out. Each item is an id — a rank or a glyph — and carries what that
 * character leaves out as letters right behind it: `?z=2099e,356,3se` expands three characters,
 * leaves out the mentions of the first and the last, and the Signifikum ties of the last. Nothing is set for
 * the picture as a whole: what the whole picture leaves out, every one of its characters leaves
 * out. `legacy` reads the older `?q=2099,3`, which named the hushed characters a second time, so
 * that links shared back then still arrive. Ids that name nobody are dropped, an id twice named
 * counts once, a letter is read in either case, and one that names no role is passed over — `b`,
 * which once stood for the parts in both roles at once, among them, so an older link carrying it
 * keeps those ties rather than losing them twice over.
 */
export function readTrail(guzi: Guzi, z: string, legacy?: string | null): Address {
	const trail: number[] = [];
	const filters = new Map<number, Set<Filter>>();
	const own = (rank: number) => {
		if (!filters.has(rank)) filters.set(rank, new Set());
		return filters.get(rank)!;
	};
	for (const part of z.split(',')) {
		const id = part.trim();
		// a glyph is never Latin, so a run of letters at the end is always settings, never the id
		const flags = /[A-Za-z]*$/.exec(id)![0].toLowerCase();
		const name = id.slice(0, id.length - flags.length);
		const rank = name ? lookupNode(guzi, name)?.rank : undefined;
		if (rank === undefined) continue;
		if (!trail.includes(rank)) trail.push(rank);
		const set = own(rank);
		for (const f of FILTERS) if (flags.includes(f)) set.add(f);
	}
	for (const part of (legacy ?? '').split(',')) {
		const rank = lookupNode(guzi, part.trim())?.rank;
		if (rank !== undefined && trail.includes(rank)) own(rank).add('e');
	}
	return { trail, filters };
}

/**
 * The `?z=` of such an address: every character with its own letters behind it, in the order
 * `FILTERS` lays down, so that one picture is always the same link. A character not on the trail
 * takes its settings with it.
 */
export function writeTrail({ trail, filters }: Address): string {
	return trail.map((r) => `${r}${letters(filters.get(r))}`).join(',');
}

/**
 * A character and one of its parts both simplified, 還 → 还 and within it 睘 → 不: the long
 * forms `L` and `l`, the short ones `S` and `s`. Drawn right, the two simplifications run side by
 * side, like the rungs of a ladder whose rails are the ties to the part.
 */
export interface Ladder {
	L: GraphNode;
	S: GraphNode;
	l: GraphNode;
	s: GraphNode;
}

const isPart = (e: GraphEdge) => TIERS[e.kind] === 1 || TIERS[e.kind] === 2;

/** The ladders of a picture: two simplifications whose long forms are tied by a part, and whose short forms are. */
export function ladders(edges: GraphEdge[]): Ladder[] {
	const parts = new Map<GraphNode, Set<GraphNode>>();
	for (const e of edges) {
		if (!isPart(e)) continue;
		// the part points at what it helps to build
		if (!parts.has(e.target)) parts.set(e.target, new Set());
		parts.get(e.target)!.add(e.source);
	}
	const simplified = edges.filter((e) => e.kind === 'vereinfacht');
	const found: Ladder[] = [];
	for (const whole of simplified) {
		for (const part of simplified) {
			const [L, S, l, s] = [whole.source, whole.target, part.source, part.target];
			if (parts.get(L)?.has(l) && parts.get(S)?.has(s)) found.push({ L, S, l, s });
		}
	}
	return found;
}

/** Run the simulation to rest up front: the picture is static, deterministic and jitter-free. */
function layout(
	nodes: GraphNode[],
	edges: GraphEdge[],
	origin: GraphNode,
	added: GraphNode[],
	aspect: number,
	p: LayoutParams,
	first: boolean,
	// a grown graph starts close to rest — go easy on it, so the old parts barely move
	heat: number
) {
	const pairs = p.ladder > 0 || p.seedLadders ? ladders(edges) : [];
	const glyph = p.placement > 0 ? placed(edges, origin) : [];
	// Newcomers tied to one another start out side by side: the simulation hardly ever pulls a
	// node past the others once it has settled, so a scattered start ends in crossing edges.
	const order = sideBySide(added, edges, p.seedLadders ? pairs : [], origin);
	// room enough on the ring for all of them, so none is pushed behind another
	const ring = Math.max(p.ring.least, (added.length * p.ring.room) / (2 * Math.PI));
	// How much wider or taller than the box the layout was tuned for, and how far the rings are
	// drawn out to match: in that box they are circles.
	const wider = aspect / TUNED;
	const stretch = wider ** p.ring.stretch;
	if (first) {
		// Where simplifications are to point left to right, the ring is turned so that the long
		// form of the root, with its parts, starts out on the left — or its short form on the right.
		const turn = p.direction > 0 ? leftToRight(order, edges, origin) : 0;
		// around the root, which is pinned at 0,0 — flattened, like the box it is shown in
		order.forEach((n, i) => {
			const a = (i / order.length) * 2 * Math.PI + turn;
			n.x = ring * Math.cos(a) * stretch;
			n.y = (ring * Math.sin(a) * p.ring.flatten) / stretch;
		});
		// The parts start out on the side of their whole they sit on, the first place a part has
		// counting: the simulation hardly ever pulls a node past the others once it has settled.
		const put = new Set<GraphNode>();
		for (const e of glyph) {
			const { source: part, target: whole, place } = e;
			if (put.has(part) || part.step !== null) continue;
			put.add(part);
			const d = whole === origin ? ring : p.springs[TIERS[e.kind]].distance;
			part.x = whole.x + d * place!.x * stretch;
			part.y = whole.y + (d * place!.y * p.ring.flatten) / stretch;
		}
	} else {
		// newcomers fan out from their origin, away from the root and thus from the older parts
		const out = Math.atan2(origin.y, origin.x);
		order.forEach((n, i) => {
			const a = out + ((i + 1) / (order.length + 1) - 0.5) * Math.PI * p.fan.angle;
			n.x = origin.x + p.fan.radius * Math.cos(a);
			n.y = origin.y + p.fan.radius * Math.sin(a);
		});
	}

	// the legs of the trail are longer, so every expanded node gets room for its own neighbours
	const leg = (e: GraphEdge) => e.source.step !== null && e.target.step !== null;
	// A hub pulls with the sum of its springs. d3 weakens each by the degree of the busier end;
	// here that is up to `hub`.
	const degree = new Map<GraphNode, number>();
	for (const { source, target } of edges) {
		degree.set(source, (degree.get(source) ?? 0) + 1);
		degree.set(target, (degree.get(target) ?? 0) + 1);
	}
	const busy = (e: GraphEdge) => Math.min(degree.get(e.source)!, degree.get(e.target)!) ** p.hub;
	const spring = (e: GraphEdge) => p.springs[TIERS[e.kind]];
	const sim = forceSimulation(nodes)
		.force(
			'link',
			forceLink<GraphNode, GraphEdge>(edges)
				.distance((e) => (leg(e) ? p.leg.distance : spring(e).distance))
				.strength((e) => (leg(e) && p.leg.strength !== null ? p.leg.strength : spring(e).strength) / busy(e))
		)
		.force('charge', forceManyBody().strength(p.charge.strength).distanceMax(p.charge.distanceMax))
		.force('collide', forceCollide(p.collide))
		// the pull to the middle is weaker along the longer side of the box, so the picture takes on its shape
		.force('x', forceX(0).strength(p.centre.x / wider ** p.centre.aspect))
		.force('y', forceY(0).strength(p.centre.y * wider ** p.centre.aspect))
		// The newcomers keep to a ring around their origin. Left to themselves, a crowd of them
		// piles up in layers, and the edges to the outer ones run under the inner ones.
		.force('ring', ellipse(added, origin, ring * stretch, ring / stretch, p.ring.strength))
		.stop();
	if (p.ladder > 0) sim.force('ladder', rungs(pairs, p.ladder));
	if (p.direction > 0) sim.force('direction', rightwards(edges, p.springs[0].distance, p.direction));
	if (p.clearance.strength > 0) sim.force('clearance', clearance(nodes, edges, p.clearance));
	if (p.placement > 0) sim.force('placement', placement(glyph, spring, p.placement));
	sim.alpha(heat);
	sim.tick(p.ticks);
}

/** Like d3's `forceRadial`, but pulls the nodes towards an ellipse around `centre`. */
function ellipse(nodes: GraphNode[], centre: { x: number; y: number }, rx: number, ry: number, strength: number) {
	const { x, y } = centre;
	return (alpha: number) => {
		for (const n of nodes) {
			const [dx, dy] = [n.x - x, n.y - y];
			// how far out the node is, where the ellipse is 1
			const d = Math.hypot(dx / rx, dy / ry) || 1e-6;
			const k = ((1 - d) / d) * strength * alpha;
			n.vx! += dx * k;
			n.vy! += dy * k;
		}
	};
}

/** Pulls the two rungs of each ladder towards the same vector, `S − L = s − l`. */
function rungs(pairs: Ladder[], strength: number) {
	return (alpha: number) => {
		const k = (strength * alpha) / 4;
		for (const { L, S, l, s } of pairs) {
			const dx = (S.x - L.x - (s.x - l.x)) * k;
			const dy = (S.y - L.y - (s.y - l.y)) * k;
			S.vx! -= dx;
			S.vy! -= dy;
			L.vx! += dx;
			L.vy! += dy;
			s.vx! += dx;
			s.vy! += dy;
			l.vx! -= dx;
			l.vy! -= dy;
		}
	};
}

/** Pulls every simplification towards `target − source = (length, 0)`: the long form on the left. */
function rightwards(edges: GraphEdge[], length: number, strength: number) {
	const simplified = edges.filter((e) => e.kind === 'vereinfacht');
	return (alpha: number) => {
		const k = (strength * alpha) / 2;
		for (const { source, target } of simplified) {
			const dx = (target.x - source.x - length) * k;
			const dy = (target.y - source.y) * k;
			target.vx! -= dx;
			target.vy! -= dy;
			source.vx! += dx;
			source.vy! += dy;
		}
	};
}

/**
 * The part edges whose place in the glyph counts: those into the character, into its long form,
 * and into their parts, and theirs, down to the last one. Breadth first, the character's own first.
 */
export function placed(edges: GraphEdge[], origin: GraphNode): GraphEdge[] {
	const wholes = [origin];
	for (const e of edges) if (e.kind === 'vereinfacht' && e.target === origin) wholes.push(e.source);
	const seen = new Set(wholes);
	const parts = edges.filter(isPart);
	const found: GraphEdge[] = [];
	for (let i = 0; i < wholes.length; i++) {
		for (const e of parts) {
			if (e.target !== wholes[i]) continue;
			if (e.place) found.push(e);
			if (seen.has(e.source)) continue;
			seen.add(e.source);
			wholes.push(e.source);
		}
	}
	return found;
}

/** Pulls the part of every edge towards `whole + length · place`: to the side of the whole it sits on. */
function placement(edges: GraphEdge[], spring: (e: GraphEdge) => Spring, strength: number) {
	return (alpha: number) => {
		const k = (strength * alpha) / 2;
		for (const e of edges) {
			const { source: part, target: whole, place } = e;
			const length = spring(e).distance;
			const dx = (part.x - whole.x - length * place!.x) * k;
			const dy = (part.y - whole.y - length * place!.y) * k;
			part.vx! -= dx;
			part.vy! -= dy;
			whole.vx! += dx;
			whole.vy! += dy;
		}
	};
}

/**
 * Pushes a node off an edge it is no end of, where it comes closer than `R + margin` — along the
 * normal of the edge, the ends of which take the push back in the proportion they are near.
 */
function clearance(nodes: GraphNode[], edges: GraphEdge[], { strength, margin, from }: LayoutParams['clearance']) {
	const reach = R + margin;
	let tick = 0;
	return (alpha: number) => {
		if (tick++ < from) return;
		for (const { source: a, target: b } of edges) {
			const [ex, ey] = [b.x - a.x, b.y - a.y];
			const long = ex * ex + ey * ey;
			if (long === 0) continue;
			const [x0, x1] = [Math.min(a.x, b.x) - reach, Math.max(a.x, b.x) + reach];
			const [y0, y1] = [Math.min(a.y, b.y) - reach, Math.max(a.y, b.y) + reach];
			for (const n of nodes) {
				if (n === a || n === b || n.x < x0 || n.x > x1 || n.y < y0 || n.y > y1) continue;
				const t = ((n.x - a.x) * ex + (n.y - a.y) * ey) / long;
				// beyond the ends, collision keeps the nodes apart
				if (t <= 0 || t >= 1) continue;
				const [dx, dy] = [n.x - a.x - t * ex, n.y - a.y - t * ey];
				const d = Math.hypot(dx, dy) || 1e-6;
				if (d >= reach) continue;
				const k = ((reach - d) / d) * strength * alpha;
				n.vx! += dx * k;
				n.vy! += dy * k;
				a.vx! -= dx * k * (1 - t);
				a.vy! -= dy * k * (1 - t);
				b.vx! -= dx * k * t;
				b.vy! -= dy * k * t;
			}
		}
	};
}

/**
 * How far to turn the first ring so that the long form of the root, and what follows it in the
 * order, starts out on the left — or, where the root is a long form itself, its short form on the right.
 */
function leftToRight(order: GraphNode[], edges: GraphEdge[], origin: GraphNode): number {
	const simplified = edges.filter((e) => e.kind === 'vereinfacht');
	const long = simplified.find((e) => e.target === origin)?.source;
	const short = simplified.find((e) => e.source === origin)?.target;
	const at = (n: GraphNode | undefined) => (n ? order.indexOf(n) : -1);
	let [i, goal] = [at(long), Math.PI];
	if (i < 0) [i, goal] = [at(short), 0];
	if (i < 0) return 0;
	// the long form leads its parts in the order: aim at the middle of the group
	const tied = new Set(
		edges.flatMap((e) => (e.source === order[i] ? [e.target] : e.target === order[i] ? [e.source] : []))
	);
	let j = i;
	while (j + 1 < order.length && tied.has(order[j + 1])) j++;
	return goal - ((i + j) / 2 / order.length) * 2 * Math.PI;
}

/**
 * The nodes in an order that keeps those tied to one another together, the largest group first —
 * and, given ladders, the nodes of each one next to each other, so its rungs start out parallel.
 */
function sideBySide(nodes: GraphNode[], edges: GraphEdge[], pairs: Ladder[] = [], origin?: GraphNode): GraphNode[] {
	const ties = new Map(nodes.map((n) => [n, [] as GraphNode[]]));
	for (const { source, target } of edges) {
		if (ties.has(source) && ties.has(target)) {
			ties.get(source)!.push(target);
			ties.get(target)!.push(source);
		}
	}
	const seen = new Set<GraphNode>();
	const groups: GraphNode[][] = [];
	for (const n of nodes) {
		if (seen.has(n)) continue;
		// breadth first, so each one lands near those it is tied to
		const group = [n];
		seen.add(n);
		for (let i = 0; i < group.length; i++) {
			for (const m of ties.get(group[i])!) {
				if (!seen.has(m)) {
					seen.add(m);
					group.push(m);
				}
			}
		}
		groups.push(group);
	}
	const order = groups.sort((a, b) => b.length - a.length).flat();
	for (const ladder of pairs) {
		const run = rungsInLine(ladder, origin);
		if (!run.every((n) => ties.has(n))) continue;
		// the run takes the place of the first of its nodes
		const at = Math.min(...run.map((n) => order.indexOf(n)));
		const rest = order.filter((n) => !run.includes(n));
		const before = order.slice(0, at).filter((n) => !run.includes(n)).length;
		order.splice(0, order.length, ...rest.slice(0, before), ...run, ...rest.slice(before));
	}
	return order;
}

/**
 * The nodes of a ladder in the order that makes its rungs parallel on a ring. Around the root, the
 * corner across from it goes between the other two; with all four on the ring, the two rungs are
 * the two parallel chords `L → S` and `l → s`.
 */
function rungsInLine({ L, S, l, s }: Ladder, origin?: GraphNode): GraphNode[] {
	if (origin === S) return [L, l, s];
	if (origin === L) return [S, s, l];
	if (origin === s) return [l, L, S];
	if (origin === l) return [s, S, L];
	return [L, l, s, S];
}
