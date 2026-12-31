/**
 * The measures of the plan, step 3 — each a pure function of a laid-out `Graph`, and each but the
 * raw counts normalised to 0 (ideal) … 1 (as bad as it gets).
 */
import {
	ladders,
	placed,
	TIERS,
	type Graph,
	type GraphEdge,
	type GraphNode,
	type Ladder
} from '../../src/lib/graph.ts';

/** The radius of a node as drawn. */
export const R = 22;

type P = { x: number; y: number };
const len = (e: GraphEdge) => Math.hypot(e.target.x - e.source.x, e.target.y - e.source.y);
const isLeg = (e: GraphEdge) => e.source.step !== null && e.target.step !== null;

/** Whether the segments a–b and c–d cross properly. */
export function crosses(a: P, b: P, c: P, d: P): boolean {
	const o = (p: P, q: P, r: P) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
	const [d1, d2, d3, d4] = [o(c, d, a), o(c, d, b), o(a, b, c), o(a, b, d)];
	return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function segmentDistance(p: P, a: P, b: P): number {
	const [ex, ey] = [b.x - a.x, b.y - a.y];
	const l = ex * ex + ey * ey;
	const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l)) : 0;
	return Math.hypot(p.x - a.x - t * ex, p.y - a.y - t * ey);
}

/**
 * A. Hierarchy, locally: at every node, every pair of its edges from different tiers is discordant
 * if the closer tie is the longer edge — weighted by how many tiers apart the two are. Legs of the
 * trail are left out. Null where a graph has no such pair.
 */
export function hierarchy(g: Graph): number | null {
	const at = new Map<GraphNode, GraphEdge[]>();
	for (const e of g.edges) {
		if (isLeg(e)) continue;
		for (const n of [e.source, e.target]) {
			if (!at.has(n)) at.set(n, []);
			at.get(n)!.push(e);
		}
	}
	let [bad, all] = [0, 0];
	for (const es of at.values()) {
		const ls = es.map(len);
		for (let i = 0; i < es.length; i++) {
			for (let j = 0; j < es.length; j++) {
				const w = TIERS[es[j].kind] - TIERS[es[i].kind];
				if (w <= 0) continue;
				all += w;
				if (ls[i] > ls[j]) bad += w;
			}
		}
	}
	return all ? bad / all : null;
}

/** Median edge length per tier, legs left out — for the eye. */
export function tierLengths(g: Graph): number[][] {
	const out: number[][] = [[], [], [], [], []];
	for (const e of g.edges) if (!isLeg(e)) out[TIERS[e.kind]].push(len(e));
	return out;
}

function inside(p: P, poly: P[]): boolean {
	let c = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [a, b] = [poly[i], poly[j]];
		if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
	}
	return c;
}

export interface LadderScore {
	score: number;
	cos: number;
}

/**
 * B. Paired simplifications, per ladder: parallel (1 − cos, the term that matters most), alike in
 * length, tight (no longer than the median second-tier edge), clean (the quadrilateral does not
 * cross itself, and holds no other node).
 */
export function ladderScores(g: Graph, pairs: Ladder[] = ladders(g.edges)): LadderScore[] {
	if (!pairs.length) return [];
	const second = g.edges
		.filter((e) => TIERS[e.kind] === 1 && !isLeg(e))
		.map(len)
		.sort((a, b) => a - b);
	const median = second.length ? second[Math.floor(second.length / 2)] : Infinity;
	return pairs.map(({ L, S, l, s }) => {
		const [ux, uy, vx, vy] = [S.x - L.x, S.y - L.y, s.x - l.x, s.y - l.y];
		const [lu, lv] = [Math.hypot(ux, uy) || 1e-6, Math.hypot(vx, vy) || 1e-6];
		const cos = (ux * vx + uy * vy) / (lu * lv);
		const parallel = (1 - cos) / 2;
		const alike = Math.min(1, Math.abs(Math.log(lu / lv)) / Math.LN2);
		const tight = ((lu > median ? 1 : 0) + (lv > median ? 1 : 0)) / 2;
		const quad = [L, S, s, l];
		const crossed = crosses(L, S, s, l) || crosses(S, s, l, L);
		const crowded = !crossed && g.nodes.some((n) => !quad.includes(n) && inside(n, quad));
		const clean = crossed || crowded ? 1 : 0;
		return { score: 0.5 * parallel + 0.2 * alike + 0.15 * tight + 0.15 * clean, cos };
	});
}

/** B, one direction: how far every simplification is from pointing left to right. Null without any. */
export function direction(g: Graph): number | null {
	const es = g.edges.filter((e) => e.kind === 'vereinfacht');
	if (!es.length) return null;
	let sum = 0;
	for (const e of es) sum += (1 - (e.target.x - e.source.x) / (len(e) || 1e-6)) / 2;
	return sum / es.length;
}

/**
 * B, the glyph: how far every part of the character is from the side of its whole it sits on in
 * the glyph, 0 on that side and 1 across. Null where no part has a place.
 */
export function placement(g: Graph): number | null {
	const origin = g.nodes.find((n) => n.c.rank === g.trail[g.trail.length - 1]);
	const es = origin ? placed(g.edges, origin) : [];
	if (!es.length) return null;
	let sum = 0;
	for (const e of es) {
		const [dx, dy] = [e.source.x - e.target.x, e.source.y - e.target.y];
		sum += (1 - (dx * e.place!.x + dy * e.place!.y) / (Math.hypot(dx, dy) || 1e-6)) / 2;
	}
	return sum / es.length;
}

/** C. Cases of a node closer than `R + 4` to an edge it is no end of. */
export function overNode(g: Graph): number {
	let count = 0;
	for (const e of g.edges) {
		const { source: a, target: b } = e;
		const reach = R + 4;
		const [x0, x1] = [Math.min(a.x, b.x) - reach, Math.max(a.x, b.x) + reach];
		const [y0, y1] = [Math.min(a.y, b.y) - reach, Math.max(a.y, b.y) + reach];
		for (const n of g.nodes) {
			if (n === a || n === b || n.x < x0 || n.x > x1 || n.y < y0 || n.y > y1) continue;
			if (segmentDistance(n, a, b) < reach) count++;
		}
	}
	return count;
}

/** The weight of a crossing by the closer tier of the two edges; an edge of a ladder counts as the closest. */
const CROSS = [5, 3, 2, 1.5, 1];

/** C. Crossings of edges without a shared end: their number, and their weight. */
export function crossings(g: Graph, pairs: Ladder[] = ladders(g.edges)): { count: number; weight: number } {
	const rung = new Set<GraphEdge>();
	const inLadder = (a: GraphNode, b: GraphNode) =>
		pairs.some((p) => {
			const q = [p.L, p.S, p.s, p.l];
			const [i, j] = [q.indexOf(a), q.indexOf(b)];
			return i >= 0 && j >= 0 && (Math.abs(i - j) === 1 || Math.abs(i - j) === 3);
		});
	if (pairs.length) for (const e of g.edges) if (inLadder(e.source, e.target)) rung.add(e);
	const tier = (e: GraphEdge) => (rung.has(e) ? 0 : TIERS[e.kind]);
	let [count, weight] = [0, 0];
	const es = g.edges;
	for (let i = 0; i < es.length; i++) {
		const a = es[i];
		const [ax0, ax1] = [Math.min(a.source.x, a.target.x), Math.max(a.source.x, a.target.x)];
		const [ay0, ay1] = [Math.min(a.source.y, a.target.y), Math.max(a.source.y, a.target.y)];
		for (let j = i + 1; j < es.length; j++) {
			const b = es[j];
			if (a.source === b.source || a.source === b.target || a.target === b.source || a.target === b.target) continue;
			if (Math.max(b.source.x, b.target.x) < ax0 || Math.min(b.source.x, b.target.x) > ax1) continue;
			if (Math.max(b.source.y, b.target.y) < ay0 || Math.min(b.source.y, b.target.y) > ay1) continue;
			if (!crosses(a.source, a.target, b.source, b.target)) continue;
			count++;
			weight += CROSS[Math.min(tier(a), tier(b))];
		}
	}
	return { count, weight };
}

/** C. Angular resolution: the smallest angle at a node against 2π / degree, over the nodes of degree two and more. */
export function angular(g: Graph): number | null {
	const at = new Map<GraphNode, number[]>();
	for (const { source: a, target: b } of g.edges) {
		const ang = Math.atan2(b.y - a.y, b.x - a.x);
		if (!at.has(a)) at.set(a, []);
		if (!at.has(b)) at.set(b, []);
		at.get(a)!.push(ang);
		at.get(b)!.push(ang > 0 ? ang - Math.PI : ang + Math.PI);
	}
	let [sum, n] = [0, 0];
	for (const angs of at.values()) {
		if (angs.length < 2) continue;
		angs.sort((a, b) => a - b);
		let least = angs[0] + 2 * Math.PI - angs[angs.length - 1];
		for (let i = 1; i < angs.length; i++) least = Math.min(least, angs[i] - angs[i - 1]);
		sum += 1 - Math.min(1, least / ((2 * Math.PI) / angs.length));
		n++;
	}
	return n ? sum / n : null;
}

export interface Box {
	name: string;
	/** Width over height as `aspectStep` rounds it: what the layout sees. */
	step: number;
	w: number;
	h: number;
	/** Whether legibility counts here — not on a phone showing a five-trail, which the reader zooms. */
	legible: boolean;
}

/**
 * D. Legibility, once `RefGraph` has fitted the picture into the box: the radius of a node in CSS
 * pixels, penalised below 16, and how far the shape of the picture is from that of the box.
 */
export function legibility(g: Graph, box: Box): { score: number; px: number } {
	const pad = R + 14;
	const xs = g.nodes.map((n) => n.x);
	const ys = g.nodes.map((n) => n.y);
	const a = box.w / box.h;
	const [bw, bh] = [Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad];
	const floor = 300 / Math.min(a, 1);
	const short = Math.max(bw / a, bh, floor);
	const px = (R * box.h) / short;
	const small = Math.min(1, Math.max(0, (16 - px) / 8));
	const shape = short === floor ? 0 : Math.min(1, Math.abs(Math.log(bw / bh / a)) / Math.log(4));
	return { score: 0.7 * small + 0.3 * shape, px };
}

/** F. The mean speed of the free nodes after the last tick. */
export function restless(g: Graph): number {
	const free = g.nodes.filter((n) => n.fx == null);
	return free.length ? free.reduce((s, n) => s + Math.hypot(n.vx ?? 0, n.vy ?? 0), 0) / free.length : 0;
}

/** E. How far the nodes of `before` that were free to move have moved in `after`, on average. */
export function moved(before: Graph, after: Graph): number {
	const at = new Map(after.nodes.map((n) => [n.c.rank, n]));
	let [sum, n] = [0, 0];
	for (const b of before.nodes) {
		const a = at.get(b.c.rank);
		if (!a || a.fx != null) continue;
		sum += Math.hypot(a.x - b.x, a.y - b.y);
		n++;
	}
	return n ? sum / n : 0;
}
