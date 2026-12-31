/** One preset on one graph in one box: the raw record, and the scores the objective is made of. */
import type { Guzi } from '../../src/lib/data.ts';
import { explore, ladders, prune, type Graph, type LayoutParams } from '../../src/lib/graph.ts';
import type { Item, View } from './corpus.ts';
import { mean, quantile } from './load.ts';
import * as m from './metrics.ts';

/** What one layout of one graph in one box comes to, raw. */
export interface Rec {
	id: string;
	box: string;
	nodes: number;
	edges: number;
	hierarchy: number | null;
	/** Mean ladder score, and the cosine of every ladder. */
	ladder: number | null;
	cosines: number[];
	direction: number | null;
	placement: number | null;
	over: number;
	crossings: number;
	crossWeight: number;
	angular: number | null;
	legibility: number | null;
	px: number;
	/** Mean distance moved per step (G only). */
	moved: number | null;
	rest: number;
	/** Milliseconds per layout step: for the eye and for `--serial`, never for the objective. */
	ms: number[];
	/** What every layout step costs, reckoned and not timed: see `work`. */
	work: number[];
	/** How many graphs of the corpus this one stands for, see `zSample`. */
	weight: number;
	/** Median edge length per tier. */
	tiers: (number | null)[];
}

/**
 * The cost of one layout step, reckoned from the size of the graph: the ticks times n · log n of
 * the repulsion and the collision, plus what `clearance` tests. Fitted to timings on one thread
 * (R² 0.99), a unit is 2.56 · 10⁻⁴ ms there: see `MS`. A timing differs from run to run, and
 * under the load of the workers by more than any two presets do.
 */
export function work(g: Graph, p: LayoutParams): number {
	const [n, e] = [g.nodes.length, g.edges.length];
	const clearing = p.clearance.strength > 0 ? Math.max(0, p.ticks - p.clearance.from) : 0;
	return p.ticks * n * Math.log2(n + 1) + 0.02 * clearing * n * e;
}

/** Milliseconds per unit of `work`, on the machine it was fitted on. */
export const MS = 2.56e-4;

export function evaluate(guzi: Guzi, params: LayoutParams, item: Item, box: m.Box): Rec {
	const opts = { aspect: box.step, params };
	const ms: number[] = [];
	const cost: number[] = [];
	let g: Graph;
	let movedBy: number | null = null;
	if (item.view === 'Z') {
		const t = performance.now();
		g = explore(guzi, [item.rank], opts);
		ms.push(performance.now() - t);
		cost.push(work(g, params));
	} else {
		const steps: Graph[] = [];
		for (let k = 1; k <= item.trail.length; k++) {
			const t = performance.now();
			steps.push(explore(guzi, item.trail.slice(0, k), opts));
			ms.push(performance.now() - t);
			cost.push(work(steps[k - 1], params));
		}
		const moves = steps.slice(1).map((s, i) => m.moved(steps[i], s));
		g = steps[steps.length - 1];
		if (item.pruned) {
			const t = performance.now();
			const p = prune(g, item.trail);
			ms.push(performance.now() - t);
			cost.push(work(p, params));
			moves.push(m.moved(g, p));
			g = p;
		}
		movedBy = mean(moves);
	}
	const pairs = ladders(g.edges);
	const ls = m.ladderScores(g, pairs);
	const cross = m.crossings(g, pairs);
	const leg = m.legibility(g, box);
	return {
		id: item.id,
		box: box.name,
		nodes: g.nodes.length,
		edges: g.edges.length,
		hierarchy: m.hierarchy(g),
		ladder: ls.length ? mean(ls.map((l) => l.score)) : null,
		cosines: ls.map((l) => l.cos),
		direction: m.direction(g),
		placement: m.placement(g),
		over: m.overNode(g),
		crossings: cross.count,
		crossWeight: cross.weight,
		angular: m.angular(g),
		legibility: box.legible ? leg.score : null,
		px: leg.px,
		moved: movedBy,
		rest: m.restless(g),
		ms,
		work: cost,
		weight: item.view === 'Z' ? (item.weight ?? 1) : 1,
		tiers: m.tierLengths(g).map((ls) => (ls.length ? quantile(ls, 0.5) : null))
	};
}

/**
 * Per graph and box, what DEFAULT comes to. Crossings and moves are scored against it, and so are
 * the limits of `penalty`: always on the very graphs a preset is scored on.
 */
export type Baseline = Record<string, { crossWeight: number; moved: number | null; rest: number; work: number[] }>;
export const key = (r: { id: string; box: string }) => `${r.id}@${r.box}`;

export const WEIGHTS = {
	ladder: 3,
	over: 3,
	hierarchy: 2,
	crossings: 2,
	legibility: 2,
	moved: 2,
	angular: 1,
	direction: 1,
	placement: 1
};
export type Measure = keyof typeof WEIGHTS;

/** The normalised scores of one record, 0 ideal … 1 as bad as it gets; null where a measure does not apply. */
export function scores(r: Rec, base: Baseline): Record<Measure, number | null> {
	const b = base[key(r)];
	return {
		ladder: r.ladder,
		// Cases per edge: a large penalty per case, a single one in a graph of ten edges comes to 0.29.
		// And none that saturates in a crowd, a five-trail at the median of DEFAULT comes to 0.58.
		over: r.edges ? r.over / (r.over + 0.25 * r.edges) : 0,
		hierarchy: r.hierarchy,
		crossings: b ? r.crossWeight / (r.crossWeight + b.crossWeight + 1) : null,
		legibility: r.legibility,
		moved:
			r.moved === null || !b || b.moved === null ? null : r.moved + b.moved > 0 ? r.moved / (r.moved + b.moved) : 0,
		angular: r.angular,
		direction: r.direction,
		placement: r.placement
	};
}

export interface Scorecard {
	/** The objective: half the mean over the boxes, half the worst box. */
	J: number;
	/** J plus the penalties of the constraints: what the search minimises. */
	objective: number;
	boxes: Record<string, { J: number; measures: Partial<Record<Measure, { mean: number; p90: number }>> }>;
	/**
	 * Share of small Z graphs (≤ 12 nodes) with any edge over a node, in the worst box. Weighted, so
	 * it is the share among all characters although the sample holds more ladders than they do.
	 */
	overShare: number;
	/** Share of all graphs with any edge over a node, and with any crossing, in the worst box. */
	anyOver: number;
	anyCross: number;
	meanCrossings: number;
	meanOver: number;
	/** Ladders parallel within ~25°, and opposing. */
	parallel: number;
	opposing: number;
	rest: { mean: number; max: number };
	ms: { median: number; p99: number };
	/** The reckoned cost per layout step, in the milliseconds of `MS`. */
	cost: { median: number; p99: number };
	moved: number | null;
	tiers: (number | null)[];
	/** What DEFAULT comes to on the same graphs and boxes: what `penalty` holds the preset against. */
	limits: Limits;
}

/**
 * The measures that count for J — `direction` only where the preset asks simplifications to point
 * one way, `placement` only where it asks the parts to lie as in the glyph.
 */
export function measuresOf(view: View, params: LayoutParams): Measure[] {
	const all: Measure[] = ['ladder', 'over', 'hierarchy', 'crossings', 'legibility', 'angular'];
	if (view === 'G') all.push('moved');
	if (params.direction > 0) all.push('direction');
	if (params.placement > 0) all.push('placement');
	return all;
}

/** Limits a preset has to keep: null where the baseline does not know the graphs. */
export interface Limits {
	cost: { median: number; p99: number } | null;
	moved: number | null;
	rest: number | null;
}

/** DEFAULT on the graphs and boxes of `recs`. */
function limitsOf(recs: Rec[], base: Baseline): Limits {
	const known = recs.flatMap((r) => (base[key(r)] ? [base[key(r)]] : []));
	const cost = known.flatMap((b) => b.work.map((w) => w * MS));
	const moved = known.flatMap((b) => (b.moved === null ? [] : [b.moved]));
	return {
		cost: cost.length ? { median: quantile(cost, 0.5), p99: quantile(cost, 0.99) } : null,
		moved: moved.length ? mean(moved) : null,
		rest: known.length ? Math.max(mean(known.map((b) => b.rest)), 1e-3) : null
	};
}

export function scorecard(view: View, params: LayoutParams, recs: Rec[], base: Baseline): Scorecard {
	const byBox = new Map<string, Rec[]>();
	for (const r of recs) {
		if (!byBox.has(r.box)) byBox.set(r.box, []);
		byBox.get(r.box)!.push(r);
	}
	const measures = measuresOf(view, params);
	const boxes: Scorecard['boxes'] = {};
	let [overShare, anyOver, anyCross] = [0, 0, 0];
	for (const [box, rs] of byBox) {
		const sc = rs.map((r) => scores(r, base));
		let J = 0;
		const ms: Scorecard['boxes'][string]['measures'] = {};
		for (const k of measures) {
			const xs = sc.map((s) => s[k]).filter((x): x is number => x !== null);
			if (!xs.length) continue;
			const s = { mean: mean(xs), p90: quantile(xs, 0.9) };
			ms[k] = s;
			J += WEIGHTS[k] * (0.7 * s.mean + 0.3 * s.p90);
		}
		boxes[box] = { J, measures: ms };
		const small = rs.filter((r) => r.nodes <= 12);
		const weight = (xs: Rec[]) => xs.reduce((s, r) => s + r.weight, 0);
		if (view === 'Z' && small.length)
			overShare = Math.max(overShare, weight(small.filter((r) => r.over > 0)) / weight(small));
		anyOver = Math.max(anyOver, rs.filter((r) => r.over > 0).length / rs.length);
		anyCross = Math.max(anyCross, rs.filter((r) => r.crossings > 0).length / rs.length);
	}
	const Js = Object.values(boxes).map((b) => b.J);
	const J = 0.5 * mean(Js) + 0.5 * Math.max(...Js);
	const cos = recs.flatMap((r) => r.cosines);
	const rest = recs.map((r) => r.rest);
	const ms = recs.flatMap((r) => r.ms);
	const cost = recs.flatMap((r) => r.work.map((w) => w * MS));
	const moved = recs.flatMap((r) => (r.moved === null ? [] : [r.moved]));
	const card: Scorecard = {
		J,
		objective: J,
		boxes,
		overShare,
		anyOver,
		anyCross,
		meanCrossings: mean(recs.map((r) => r.crossings)),
		meanOver: mean(recs.map((r) => r.over)),
		parallel: cos.length ? cos.filter((c) => c > 0.9).length / cos.length : NaN,
		opposing: cos.length ? cos.filter((c) => c < 0).length / cos.length : NaN,
		rest: { mean: mean(rest), max: Math.max(...rest) },
		ms: { median: quantile(ms, 0.5), p99: quantile(ms, 0.99) },
		cost: { median: quantile(cost, 0.5), p99: quantile(cost, 0.99) },
		moved: moved.length ? mean(moved) : null,
		tiers: [0, 1, 2, 3, 4].map((t) => {
			const xs = recs.flatMap((r) => (r.tiers[t] === null ? [] : [r.tiers[t]!]));
			return xs.length ? quantile(xs, 0.5) : null;
		}),
		limits: limitsOf(recs, base)
	};
	card.objective += penalty(view, card);
	return card;
}

/**
 * What breaking a constraint costs in the search: each is steep beyond its limit. All of it is
 * reckoned, nothing timed, so the same preset always comes to the same objective. The budget in
 * real milliseconds is held against the finalists, with `run.mjs score --serial`.
 */
export function penalty(view: View, c: Scorecard): number {
	const { cost, moved, rest } = c.limits;
	let p = 0;
	if (view === 'Z') p += 20 * Math.max(0, c.overShare - 0.02);
	if (cost) {
		p += 2 * Math.max(0, c.cost.median / cost.median - 1.5);
		// under 100 ms, or where the largest graphs are over that today, no more than today
		p += 0.05 * Math.max(0, c.cost.p99 - Math.max(100, cost.p99));
	}
	if (moved && c.moved !== null) p += 2 * Math.max(0, c.moved / moved - 1.2);
	if (rest) p += 5 * Math.max(0, c.rest.mean / rest - 3);
	return p;
}
