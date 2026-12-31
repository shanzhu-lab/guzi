/** The two corpora of the plan, step 4, as seeded, reproducible lists — and the fixed panel of the contact sheet. */
import { characterOf, CJK, nodeOfGlyph, type Guzi } from '../../src/lib/data.ts';
import { explore, ladders } from '../../src/lib/graph.ts';
import type { Box } from './metrics.ts';
import { pick, random, shuffle } from './load.ts';

/** One expanded character, as on `/zeichen/[id]`. */
export interface ZItem {
	id: string;
	view: 'Z';
	rank: number;
	name: string;
	nodes: number;
	ladders: number;
	/** In a sample: how many characters of its kind (size class, ladder or none) this one stands for. */
	weight?: number;
}

/** A trail of five expanded characters, as on `/graph`. */
export interface GItem {
	id: string;
	view: 'G';
	sort: 'walk' | 'typed' | 'simpl';
	trail: number[];
	/** Typed in: the dead ends of every character are left out, as on the page. */
	pruned: boolean;
	name: string;
}

export type Item = ZItem | GItem;
export type View = 'Z' | 'G';

/** The boxes the views are scored on: step @ pixels, see the table in the plan. */
export const BOXES: Record<View, Box[]> = {
	Z: [
		{ name: 'phone', step: 1.56, w: 359, h: 256, legible: true },
		{ name: 'laptop', step: 1.25, w: 591, h: 462, legible: true },
		{ name: 'desktop', step: 1, w: 591, h: 592, legible: true },
		{ name: 'tablet', step: 3.05, w: 710, h: 256, legible: true },
		{ name: 'large', step: 0.64, w: 591, h: 952, legible: true }
	],
	G: [
		{ name: 'phone', step: 1.56, w: 359, h: 256, legible: false },
		{ name: 'laptop', step: 1.95, w: 1014, h: 525, legible: true },
		{ name: 'tablet', step: 2.44, w: 786, h: 291, legible: true },
		{ name: 'upright', step: 0.8, w: 539, h: 636, legible: true },
		{ name: 'large', step: 1.25, w: 868, h: 652, legible: true }
	]
};

/** All nine steps of `aspectStep`, for the final numbers of Z: a column 591 wide, or a strip 256 high. */
export const NINE: Box[] = [0.51, 0.64, 0.8, 1, 1.25, 1.56, 1.95, 2.44, 3.05].map((step) =>
	step < 1.25
		? { name: `${step}`, step, w: 591, h: Math.round(591 / step), legible: true }
		: { name: `${step}`, step, w: Math.round(256 * step), h: 256, legible: true }
);

/** Every character, with what the stratification needs: its node count, and its ladders. */
export function zCorpus(guzi: Guzi): ZItem[] {
	return guzi.characters.map((c) => {
		const g = explore(guzi, [c.rank], {});
		return {
			id: `z${c.rank}`,
			view: 'Z',
			rank: c.rank,
			name: c.char,
			nodes: g.nodes.length,
			ladders: ladders(g.edges).length
		};
	});
}

export const sizeClass = (n: number) => (n <= 6 ? 0 : n <= 12 ? 1 : n <= 36 ? 2 : 3);

/**
 * The search sample of Z, some 400: every other graph with a ladder, and of those without one 70
 * per size class, drawn at random, or half the class where it is smaller (the few large hubs).
 * All the others are the hold-out. Both come shuffled, so that the first `n` of them are a sample
 * too, and every item with the weight that makes a share over the sample one over all characters:
 * a sample this rich in ladders would otherwise overstate what goes wrong in small graphs.
 */
export function zSample(items: ZItem[], seed = 1): { search: ZItem[]; holdout: ZItem[] } {
	const rand = random(seed);
	const chosen = new Set<ZItem>(items.filter((z) => z.ladders > 0).filter((_, i) => i % 2 === 0));
	for (let k = 0; k < 4; k++) {
		const free = items.filter((z) => sizeClass(z.nodes) === k && z.ladders === 0);
		for (const z of shuffle(rand, free).slice(0, Math.min(70, Math.ceil(free.length / 2)))) chosen.add(z);
	}
	const stratum = (z: ZItem) => `${sizeClass(z.nodes)}/${z.ladders > 0}`;
	const count = (zs: ZItem[]) => {
		const n = new Map<string, number>();
		for (const z of zs) n.set(stratum(z), (n.get(stratum(z)) ?? 0) + 1);
		return n;
	};
	const all = count(items);
	const weighted = (zs: ZItem[]) => {
		const n = count(zs);
		return shuffle(rand, zs).map((z) => ({ ...z, weight: all.get(stratum(z))! / n.get(stratum(z))! }));
	};
	return {
		search: weighted(items.filter((z) => chosen.has(z))),
		holdout: weighted(items.filter((z) => !chosen.has(z)))
	};
}

/** The runs of Chinese in Guder's prose: words and whole phrases, the stuff a reader types in. */
function prose(guzi: Guzi): string[] {
	const run = new RegExp(`(?:${CJK.source}){2,}`, 'gu');
	return guzi.characters.flatMap((c) => c.text.match(run) ?? []);
}

const hasLong = (guzi: Guzi, rank: number) => {
	const l = guzi.links.get(rank);
	return !!l && (l.simplifiedFrom.length > 0 || l.simplified.length > 0);
};

/**
 * `n` trails of five: half of them walks as clicking through makes them, a third typed in, a
 * fifth walks that prefer characters with a long form. A tenth is added again in another order.
 */
export function gCorpus(guzi: Guzi, n: number, seed: number): GItem[] {
	const rand = random(seed);
	const frequent = guzi.characters.filter((c) => c.rank <= 1500).map((c) => c.rank);
	const walk = (prefer: boolean): number[] => {
		const start = prefer ? frequent.filter((r) => guzi.byRank.get(r)!.traditional) : frequent;
		const trail = [pick(rand, start)];
		while (trail.length < 5) {
			const g = explore(guzi, trail, {});
			const open = g.nodes.filter((m) => m.step === null).map((m) => m.c.rank);
			if (!open.length) return walk(prefer);
			const long = prefer ? open.filter((r) => hasLong(guzi, r)) : [];
			trail.push(pick(rand, long.length ? long : open));
		}
		return trail;
	};
	const text = prose(guzi).join('');
	const glyphs = [...text];
	const typed = (): number[] => {
		let at = Math.floor(rand() * glyphs.length);
		const trail: number[] = [];
		while (trail.length < 5) {
			const r = nodeOfGlyph(guzi, glyphs[at++ % glyphs.length])?.rank;
			if (r !== undefined && !trail.includes(r)) trail.push(r);
		}
		return trail;
	};
	const name = (t: number[]) => t.map((r) => characterOf(guzi, r)!.char).join('');
	const out: GItem[] = [];
	for (let i = 0; i < n; i++) {
		const u = i / n;
		const sort = u < 0.5 ? 'walk' : u < 0.8 ? 'typed' : 'simpl';
		const trail = sort === 'typed' ? typed() : walk(sort === 'simpl');
		out.push({ id: `g${seed}.${i}`, view: 'G', sort, trail, pruned: sort === 'typed', name: name(trail) });
	}
	// the picture depends on the order, its quality should not
	for (const g of out.filter((_, i) => i % 10 === 0)) {
		let trail = shuffle(rand, g.trail);
		// a walk goes on from what is in the picture: keep its first step, shuffle the others
		if (g.sort !== 'typed') trail = [g.trail[0], ...shuffle(rand, g.trail.slice(1))];
		out.push({ ...g, id: `${g.id}r`, trail, name: name(trail) });
	}
	return shuffle(rand, out);
}

/** The trails of `items` that visit other characters than every trail of `others`: a hold-out must not hold the search set. */
export function apartFrom(items: GItem[], others: GItem[]): GItem[] {
	const set = (g: GItem) => [...g.trail].sort((a, b) => a - b).join();
	const seen = new Set(others.map(set));
	return items.filter((g) => !seen.has(set(g)));
}

/** The fixed panel of the contact sheet: six Z graphs per size class, a third with ladders, and the named ones. */
export function zPanel(items: ZItem[], seed = 7): ZItem[] {
	const rand = random(seed);
	const must = ['还', '过', '们', '机'].map((c) => items.find((z) => z.name === c)!);
	const hub = items.reduce((a, b) => (b.nodes > a.nodes ? b : a));
	const out = new Set([...must, hub]);
	for (let k = 0; k < 4; k++) {
		const cls = items.filter((z) => sizeClass(z.nodes) === k);
		const have = () => [...out].filter((z) => sizeClass(z.nodes) === k);
		for (const z of shuffle(
			rand,
			cls.filter((z) => z.ladders > 0)
		))
			if (have().filter((z) => z.ladders > 0).length < 2) out.add(z);
		for (const z of shuffle(
			rand,
			cls.filter((z) => z.ladders === 0)
		))
			if (have().length < 6) out.add(z);
	}
	return [...out].sort((a, b) => a.nodes - b.nodes);
}

/** The fixed panel of G: four trails of each sort, 还 · 过 · 们 · 问 · 机 among them. */
export function gPanel(guzi: Guzi, items: GItem[]): GItem[] {
	const trail = [...'还过们问机'].map((c) => guzi.byGlyph.get(c)!.rank);
	const own: GItem = { id: 'gpanel', view: 'G', sort: 'simpl', trail, pruned: false, name: '还过们问机' };
	const of = (sort: GItem['sort'], k: number) =>
		items.filter((g) => g.sort === sort && !g.id.endsWith('r')).slice(0, k);
	return [...of('walk', 4), ...of('typed', 4), own, ...of('simpl', 3)];
}
