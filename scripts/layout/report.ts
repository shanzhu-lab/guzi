/** The scorecard in the terminal: per box and measure, mean and 90th percentile, and the worst graphs. */
import type { Item, View } from './corpus.ts';
import { measuresOf, scores, type Baseline, type Measure, type Rec, type Scorecard } from './evaluate.ts';
import { mean } from './load.ts';
import type { LayoutParams } from '../../src/lib/graph.ts';

const f = (x: number | null | undefined, d = 3) =>
	x === null || x === undefined || Number.isNaN(x) ? '—' : x.toFixed(d);
const pc = (x: number) => (Number.isNaN(x) ? '—' : `${(100 * x).toFixed(1)} %`);

export function print(
	title: string,
	view: View,
	params: LayoutParams,
	card: Scorecard,
	recs: Rec[],
	base: Baseline,
	items: Item[],
	worst = 10
) {
	const measures = measuresOf(view, params);
	const boxes = Object.keys(card.boxes);
	const out: string[] = [];
	out.push(`\n== ${title} — ${view}, ${items.length} graphs × ${boxes.length} boxes`);
	out.push(`J ${f(card.J)}   objective ${f(card.objective)}`);
	out.push(['measure'.padEnd(12), ...boxes.map((b) => b.padStart(15))].join(''));
	for (const k of measures) {
		const row = boxes.map((b) => {
			const s = card.boxes[b].measures[k];
			return (s ? `${f(s.mean)} / ${f(s.p90)}` : '—').padStart(15);
		});
		out.push([k.padEnd(12), ...row].join(''));
	}
	out.push(['J per box'.padEnd(12), ...boxes.map((b) => f(card.boxes[b].J).padStart(15))].join(''));
	out.push(
		`graphs with an edge over a node ${pc(card.anyOver)} (≤ 12 nodes: ${pc(card.overShare)}), with a crossing ${pc(card.anyCross)} — worst box`
	);
	out.push(`mean crossings / edges over nodes ${f(card.meanCrossings, 1)} / ${f(card.meanOver, 1)}`);
	out.push(`ladders parallel (cos > 0.9) ${pc(card.parallel)}, opposing (cos < 0) ${pc(card.opposing)}`);
	const placed = recs.flatMap((r) => (r.placement === null ? [] : [r.placement]));
	if (placed.length)
		out.push(
			`parts off their side of the glyph ${f(mean(placed))}, graphs over 0.25 ${pc(placed.filter((x) => x > 0.25).length / placed.length)}`
		);
	out.push(`median length per tier ${card.tiers.map((t) => f(t, 0)).join(' · ')}`);
	const today = card.limits.cost ? ` (DEFAULT ${f(card.limits.cost.median, 2)}, ${f(card.limits.cost.p99, 1)})` : '';
	out.push(`ms per layout step, reckoned: median ${f(card.cost.median, 2)}, p99 ${f(card.cost.p99, 1)}${today}`);
	out.push(
		`ms per layout step, timed: median ${f(card.ms.median, 2)}, p99 ${f(card.ms.p99, 1)}   rest: mean ${f(card.rest.mean, 4)}, max ${f(card.rest.max, 3)}`
	);
	if (card.moved !== null) out.push(`mean move per step ${f(card.moved, 1)}`);

	// the worst graphs per measure, their score averaged over the boxes
	const name = new Map(items.map((i) => [i.id, i.name]));
	const byId = new Map<string, Rec[]>();
	for (const r of recs) {
		if (!byId.has(r.id)) byId.set(r.id, []);
		byId.get(r.id)!.push(r);
	}
	for (const k of measures) {
		const avg = [...byId].flatMap(([id, rs]) => {
			const xs = rs.map((r) => scores(r, base)[k as Measure]).filter((x): x is number => x !== null);
			return xs.length ? [{ id, x: mean(xs) }] : [];
		});
		avg.sort((a, b) => b.x - a.x);
		out.push(
			`worst ${k}: ${avg
				.slice(0, worst)
				.map((a) => `${name.get(a.id)} ${f(a.x, 2)}`)
				.join(', ')}`
		);
	}
	console.log(out.join('\n'));
}
