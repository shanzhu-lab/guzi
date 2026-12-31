/**
 * The search of the plan, step 5.
 *
 *   node search.mjs screen   --view Z|G [--n 2000] [--items N] [--variant params]
 *   node search.mjs variants --view Z|G [--generations 25] [--lambda 16] [--items N]
 *   node search.mjs refine   --view Z|G --variant <name>[+clearance] [--generations 150] [--lambda 20]
 *                            [--restarts 3] [--items N] [--start <preset>]
 *
 * `variants` and `refine` hold the parameters still that the screening found to move nothing:
 * `--no-freeze` searches them all.
 *   node search.mjs holdout  --view Z|G --presets <a>,<b>,<c>
 *
 * Everything lands in `out/`: the screening and its rank correlations, the variants, the refined
 * presets under `out/presets/`, and a log line per generation.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import type { LayoutParams } from '../../src/lib/graph.ts';
import { DEFAULT } from '../../src/lib/graph.ts';
import { BOXES, NINE, type Item, type View } from './corpus.ts';
import { cmaes } from './cmaes.ts';
import { measuresOf, scorecard, type Measure, type Scorecard } from './evaluate.ts';
import { flag, mean, quantile, random } from './load.ts';
import type { Box } from './metrics.ts';
import { main, Pool } from './pool.ts';
import { print } from './report.ts';
import { hypercube, Space, variantOf, VARIANTS, type Variant } from './space.ts';
import {
	baseline,
	corpus,
	drop,
	has,
	items,
	load,
	OUT,
	preset,
	record,
	RESULTS,
	save,
	searchBoxes,
	type Base
} from './store.ts';

/** Several presets at once, the workers shared out among them. */
async function scoreAll(
	pool: Pool,
	view: View,
	base: Base,
	presets: LayoutParams[],
	its: Item[],
	boxes: Box[]
): Promise<Scorecard[]> {
	const chunks = Math.max(1, Math.ceil(24 / presets.length));
	return Promise.all(
		presets.map(async (p) => scorecard(view, p, await pool.evaluate(p, its, boxes, chunks), base.recs))
	);
}

/** A scorecard in a line: the objective, and every measure as its mean over the boxes. */
function summary(card: Scorecard) {
	const boxes = Object.values(card.boxes);
	const measures: Partial<Record<Measure, number>> = {};
	// over the boxes a measure counts in: legibility does not on the phone of G
	for (const k of new Set(boxes.flatMap((b) => Object.keys(b.measures) as Measure[]))) {
		measures[k] = mean(boxes.flatMap((b) => (b.measures[k] ? [b.measures[k].mean] : [])));
	}
	return {
		objective: card.objective,
		J: card.J,
		...measures,
		overShare: card.overShare,
		parallel: card.parallel,
		cost: card.cost.median,
		rest: card.rest.mean
	};
}

const log = (file: string, line: string) => {
	console.log(line);
	mkdirSync(RESULTS, { recursive: true });
	appendFileSync(`${RESULTS}/${file}`, line + '\n');
};

/** Ranks from 0, equal values sharing the mean of theirs. */
function rank(xs: number[]): number[] {
	const order = xs.map((_, i) => i).sort((i, j) => xs[i] - xs[j]);
	const r = new Array<number>(xs.length);
	for (let k = 0; k < order.length;) {
		let end = k;
		while (end + 1 < order.length && xs[order[end + 1]] === xs[order[k]]) end++;
		for (let i = k; i <= end; i++) r[order[i]] = (k + end) / 2;
		k = end + 1;
	}
	return r;
}

/** Spearman's rank correlation. */
function spearman(a: number[], b: number[]): number {
	const [ra, rb] = [rank(a), rank(b)];
	const [ma, mb] = [mean(ra), mean(rb)];
	let [num, da, db] = [0, 0, 0];
	for (let i = 0; i < a.length; i++) {
		num += (ra[i] - ma) * (rb[i] - mb);
		da += (ra[i] - ma) ** 2;
		db += (rb[i] - mb) ** 2;
	}
	return da && db ? num / Math.sqrt(da * db) : 0;
}

/**
 * How much of `y` the parameter `x` explains whatever the shape, where a rank correlation sees
 * only what rises or falls throughout: the correlation ratio η of the ranks of `y` over five equal
 * bins of `x`, less what chance alone explains. A parameter whose best value lies mid-range has
 * ρ ≈ 0 and η well above it. On the scale of |ρ|.
 */
function eta(x: number[], y: number[], bins = 5): number {
	const n = x.length;
	if (n <= bins) return 0;
	const [rx, ry] = [rank(x), rank(y)];
	const all = mean(ry);
	const sums = Array.from({ length: bins }, () => ({ n: 0, sum: 0 }));
	let total = 0;
	ry.forEach((r, i) => {
		const b = sums[Math.min(bins - 1, Math.floor((rx[i] / n) * bins))];
		b.n++;
		b.sum += r;
		total += (r - all) ** 2;
	});
	if (!total) return 0;
	const between = sums.reduce((s, b) => s + (b.n ? b.n * (b.sum / b.n - all) ** 2 : 0), 0);
	const adjusted = 1 - ((1 - between / total) * (n - 1)) / (n - bins);
	return Math.sqrt(Math.max(0, adjusted));
}

interface Screened {
	u: number[];
	params: LayoutParams;
	summary: ReturnType<typeof summary>;
}

async function screen(pool: Pool, view: View, base: Base, its: Item[], boxes: Box[]) {
	const { name: variant, variant: v } = variantOf(flag('variant', 'params'));
	const space = new Space(view, v);
	const n = Number(flag('n', view === 'Z' ? '2000' : '600'));
	const file = `screen-${view}-${variant}.json`;
	// DEFAULT first, then the hypercube — and where a run was cut short, on from where it stopped
	const points = [space.encode(DEFAULT), ...hypercube(n, space.free.length, random(Number(flag('seed', '1'))))];
	const done: Screened[] = has(file) ? load<Screened[]>(file) : [];
	// the hypercube is another with every `--n` and `--seed`: what is kept has to be of this one
	const same = (a: number[], b?: number[]) =>
		!!b && a.length === b.length && a.every((v, k) => Math.abs(v - b[k]) < 1e-12);
	if (!done.every((d, i) => same(d.u, points[i])))
		throw new Error(
			`${OUT}/${file} is of another screening (--n, --seed, or a changed space): delete it, or run as before`
		);
	const batch = 24;
	for (let i = done.length; i < points.length; i += batch) {
		const us = points.slice(i, i + batch);
		const ps = us.map((u) => space.decode(u));
		const cards = await scoreAll(pool, view, base, ps, its, boxes);
		cards.forEach((c, k) => done.push({ u: us[k], params: ps[k], summary: summary(c) }));
		save(file, done);
		const best = done.reduce((a, b) => (b.summary.objective < a.summary.objective ? b : a));
		console.log(
			`${done.length}/${points.length}  best objective ${best.summary.objective.toFixed(3)} (DEFAULT ${done[0].summary.objective.toFixed(3)})`
		);
	}
	analyse(view, variant, space, done);
}

/** Which parameter moves which measure, which move nothing, and where the good presets lie. */
function analyse(view: View, variant: string, space: Space, done: Screened[]) {
	const rows = done.slice(1);
	const targets = ['objective', 'J', ...measuresOf(view, rows[0].params), 'overShare', 'parallel', 'cost'] as const;
	const col = (k: string) => rows.map((r) => (r.summary as Record<string, number>)[k] ?? NaN);
	const out: string[] = [
		`rank correlation ρ, parameter × measure (${rows.length} presets), and the largest η: what a parameter explains whatever the shape`
	];
	out.push(['parameter'.padEnd(18), ...targets.map((t) => t.slice(0, 9).padStart(10)), 'max η'.padStart(10)].join(''));
	const still: string[] = [];
	const good = [...rows]
		.sort((a, b) => a.summary.objective - b.summary.objective)
		.slice(0, Math.max(10, rows.length / 10));
	space.free.forEach((d, i) => {
		const x = rows.map((r) => r.u[i]);
		const both = targets.map((t) => {
			const y = col(t);
			const ok = y.map((v, k) => (Number.isFinite(v) ? k : -1)).filter((k) => k >= 0);
			const [xs, ys] = [ok.map((k) => x[k]), ok.map((k) => y[k])];
			return { rho: spearman(xs, ys), eta: eta(xs, ys) };
		});
		const rho = both.map((b) => b.rho);
		const most = Math.max(...both.map((b) => b.eta));
		// still only if it neither rises nor falls with anything, nor has a best value in between
		if (Math.max(...rho.map(Math.abs)) < 0.1 && most < 0.1) still.push(d.key);
		const gx = good.map((r) => r.u[i]);
		const span = `${quantile(gx, 0.05).toFixed(2)}–${quantile(gx, 0.95).toFixed(2)}`;
		out.push(
			[
				d.key.padEnd(18),
				...rho.map((r) => r.toFixed(2).padStart(10)),
				most.toFixed(2).padStart(10),
				`   best tenth in ${span}`
			].join('')
		);
	});
	out.push(`move nothing (|ρ| and η < 0.1 everywhere), to freeze at DEFAULT: ${still.join(', ') || 'none'}`);
	const best = good.slice(0, 10);
	out.push(`best ten: ${best.map((b) => b.summary.objective.toFixed(3)).join(' ')}`);
	console.log(out.join('\n'));
	record(`screen-${view}-${variant}.txt`, out.join('\n'));
	// the other variants are searched in the space of this one, with a force or two on top
	if (variant === 'params') save(`frozen-${view}.json`, still);
}

/** The parameters the screening found to move nothing, unless `--no-freeze` asks for all of them. */
function frozenOf(view: View): string[] {
	const frozen =
		!process.argv.includes('--no-freeze') && has(`frozen-${view}.json`) ? load<string[]>(`frozen-${view}.json`) : [];
	console.log(`held at their value: ${frozen.join(', ') || 'none'}`);
	return frozen;
}

/** CMA-ES over a space from a start, logging each generation; the best preset and its point. */
async function optimise(
	pool: Pool,
	space: Space,
	base: Base,
	its: Item[],
	boxes: Box[],
	x0: number[],
	o: {
		generations: number;
		lambda: number;
		sigma: number;
		seed: number;
		label: string;
		keep: string;
		stall?: { generations: number; gain: number };
	}
) {
	const logFile = `log-${space.view}.txt`;
	const result = await cmaes({
		x0,
		sigma: o.sigma,
		lambda: o.lambda,
		generations: o.generations,
		rand: random(o.seed),
		tolSigma: 1e-3,
		stall: o.stall,
		evaluate: async (xs) =>
			(
				await scoreAll(
					pool,
					space.view,
					base,
					xs.map((x) => space.decode(x)),
					its,
					boxes
				)
			).map((c) => c.objective),
		onGeneration: (g, best, sigma) => {
			log(logFile, `${o.label} gen ${g + 1}/${o.generations}  best ${best.f.toFixed(4)}  σ ${sigma.toFixed(3)}`);
			// the best so far, as a preset of its own: a run cut short still leaves what it found
			save(`presets/${o.keep}.partial.json`, {
				params: space.decode(best.x),
				objective: best.f,
				run: `${o.label}, cut short after generation ${g + 1} of ${o.generations}`
			});
		}
	});
	return { ...result, params: space.decode(result.x) };
}

/** The best points of a screening, in the given space — dimensions the screening did not have at their middle. */
function screened(view: View, space: Space, k: number): number[][] {
	const file = `screen-${view}-params.json`;
	if (!has(file)) return [space.encode(DEFAULT)];
	const rows = load<Screened[]>(file).sort((a, b) => a.summary.objective - b.summary.objective);
	return rows.slice(0, k).map((r) => {
		const u = space.encode(r.params);
		space.free.forEach((d, i) => {
			if (d.key === 'ladder' || d.key === 'direction' || d.key.startsWith('clearance')) u[i] = 0.5;
		});
		return u;
	});
}

async function variants(pool: Pool, view: View, base: Base, its: Item[], boxes: Box[]) {
	const generations = Number(flag('generations', '25'));
	const lambda = Number(flag('lambda', '16'));
	const frozen = frozenOf(view);
	// what an earlier run finished is kept: delete out/variants-<view>.json to run them all again
	const results: Record<string, { objective: number; J: number; card: ReturnType<typeof summary> }> = has(
		`variants-${view}.json`
	)
		? load(`variants-${view}.json`)
		: {};
	const table = () => {
		const lines = Object.entries(results).map(
			([k, r]) =>
				`${k.padEnd(28)} objective ${r.objective.toFixed(4)}  J ${r.J.toFixed(4)}  ladder ${r.card.ladder?.toFixed(3)}  over ${r.card.over?.toFixed(3)}  (≤12: ${(100 * r.card.overShare).toFixed(1)} %)  crossings ${r.card.crossings?.toFixed(3)}  parallel ${(100 * r.card.parallel).toFixed(0)} %  ms ${r.card.cost.toFixed(2)}${r.card.direction !== undefined ? `  direction ${r.card.direction.toFixed(3)}` : ''}`
		);
		lines.push(
			'With `direction` on, J and the objective hold a term the others lack: hold those variants against the rest by the measures and the contact sheet.'
		);
		return lines.join('\n');
	};
	const run = async (name: string, v: Variant) => {
		if (results[name])
			return console.log(`${name}: kept from an earlier run, objective ${results[name].objective.toFixed(4)}`);
		const space = new Space(view, v, DEFAULT, frozen);
		const [x0] = screened(view, space, 1);
		const r = await optimise(pool, space, base, its, boxes, x0, {
			generations,
			lambda,
			sigma: 0.15,
			seed: 11,
			label: name,
			keep: `${view}-variant-${name}`
		});
		const [card] = await scoreAll(pool, view, base, [r.params], its, boxes);
		results[name] = { objective: card.objective, J: card.J, card: summary(card) };
		save(`presets/${view}-variant-${name}.json`, {
			params: r.params,
			objective: card.objective,
			J: card.J,
			run: `variants, ${name}`
		});
		save(`variants-${view}.json`, results);
		record(`variants-${view}.txt`, table());
		drop(`presets/${view}-variant-${name}.partial.json`);
	};
	for (const [name, v] of Object.entries(VARIANTS)) await run(name, v);
	// then the one force with a cost, on the best of them
	const [best] = Object.entries(results).sort((a, b) => a[1].objective - b[1].objective)[0];
	await run(`${best}+clearance`, { ...VARIANTS[best], clearance: true });
	console.log(table());
}

async function refine(pool: Pool, view: View, base: Base, its: Item[], boxes: Box[]) {
	const { name, variant } = variantOf(flag('variant', 'params'), process.argv.includes('--clearance'));
	const frozen = frozenOf(view);
	const start = flag('start', '');
	// G starts where Z ended: the parameters the two share, from the Z preset
	const space = new Space(view, variant, start ? preset(start) : DEFAULT, frozen);
	const restarts = Number(flag('restarts', '3'));
	// the first restart goes on from where `variants` left this variant, the others from the screening
	const found0 = `presets/${view}-variant-${name}.json`;
	const starts = [
		...(start ? [space.encode(preset(start))] : []),
		...(has(found0) ? [space.encode(preset(found0))] : []),
		...screened(view, space, 10)
	];
	const generations = Number(flag('generations', '150'));
	const lambda = Number(flag('lambda', '20'));
	// coarse, then fine: half the graphs until the search stalls, then all of them from where it
	// stood, with a small step. `its` is shuffled, so its first half is a sample again
	const stall = { generations: Number(flag('stall', '15')), gain: 0.005 };
	const coarse = its.slice(0, Math.ceil(its.length / 2));
	const found = [];
	for (let r = 0; r < restarts; r++) {
		const x0 = starts[r % starts.length];
		const label = `${view}-${name}-r${r + 1}`;
		// a restart an earlier run finished is kept: delete its preset to run it again
		if (has(`presets/${label}.json`)) {
			const kept = load<{ objective: number; J: number }>(`presets/${label}.json`);
			found.push({ label, objective: kept.objective, J: kept.J });
			console.log(`${label}: kept from an earlier run, objective ${kept.objective.toFixed(4)}, J ${kept.J.toFixed(4)}`);
			continue;
		}
		const first = await optimise(pool, space, base, coarse, boxes, x0, {
			generations,
			lambda,
			sigma: 0.12,
			seed: 100 + r,
			label: `${name} restart ${r + 1}, ${coarse.length} graphs`,
			keep: label,
			stall
		});
		const res = await optimise(pool, space, base, its, boxes, first.x, {
			generations,
			lambda,
			sigma: 0.05,
			seed: 200 + r,
			label: `${name} restart ${r + 1}, ${its.length} graphs`,
			keep: label,
			stall
		});
		res.evaluations += first.evaluations;
		const [card] = await scoreAll(pool, view, base, [res.params], its, boxes);
		save(`presets/${label}.json`, {
			params: res.params,
			objective: card.objective,
			J: card.J,
			run: `refine ${name}, restart ${r + 1}, ${res.evaluations} evaluations on ${its.length} graphs`,
			described: space.describe(res.params)
		});
		drop(`presets/${label}.partial.json`);
		found.push({ label, objective: card.objective, J: card.J });
		record(
			`refine-${view}-${name}.txt`,
			found.map((f) => `${f.label.padEnd(36)} objective ${f.objective.toFixed(4)}  J ${f.J.toFixed(4)}`).join('\n')
		);
		console.log(`${label}: objective ${card.objective.toFixed(4)}, J ${card.J.toFixed(4)}`);
	}
	save(`refine-${view}-${name}.json`, found);
}

async function holdout(pool: Pool, view: View, base: Base) {
	const c = corpus();
	const names = ['DEFAULT', ...flag('presets', '').split(',').filter(Boolean)];
	const sets: [string, Item[], Box[]][] = [
		['search', items(c, view, 'search'), BOXES[view]],
		['holdout', items(c, view, 'holdout'), BOXES[view]],
		...(view === 'Z' ? ([['all, nine steps', items(c, view, 'all'), NINE]] as [string, Item[], Box[]][]) : [])
	];
	const lines: string[] = [];
	for (const name of names) {
		const params = preset(name);
		for (const [set, its, boxes] of sets) {
			const recs = await pool.evaluate(params, its, boxes);
			const card = scorecard(view, params, recs, base.recs);
			if (set === 'holdout') print(`${name} on the hold-out`, view, params, card, recs, base.recs, its);
			lines.push(
				`${name.padEnd(36)} ${set.padEnd(16)} J ${card.J.toFixed(4)}  objective ${card.objective.toFixed(4)}  over ≤12 ${(100 * card.overShare).toFixed(1)} %  parallel ${(100 * card.parallel).toFixed(0)} %  ms reckoned ${card.cost.median.toFixed(2)} / p99 ${card.cost.p99.toFixed(1)}`
			);
		}
	}
	console.log('\n' + lines.join('\n'));
	record(`holdout-${view}.txt`, lines.join('\n'));
}

main(async () => {
	const [cmd] = process.argv.slice(2);
	const view = flag('view', 'Z') as View;
	const c = corpus();
	const base = baseline(c);
	const limit = flag('items', '');
	const its = items(c, view, 'search', limit ? Number(limit) : view === 'G' ? 150 : undefined);
	const boxes = searchBoxes(view, base);
	const pool = new Pool();
	console.log(`${cmd} ${view}: ${its.length} graphs, boxes ${boxes.map((b) => b.name).join(', ')}`);
	if (cmd === 'screen') await screen(pool, view, base, its, boxes);
	else if (cmd === 'variants') await variants(pool, view, base, its, boxes);
	else if (cmd === 'refine') await refine(pool, view, base, its, boxes);
	else if (cmd === 'holdout') await holdout(pool, view, base);
	else throw new Error(`unknown command ${cmd}`);
	pool.close();
});
