/**
 * Evaluate one preset over one corpus and print its scorecard.
 *
 *   node run.mjs corpus                       draw the corpora, once
 *   node run.mjs baseline                     score DEFAULT everywhere: the baseline all else is compared with
 *   node run.mjs score <preset> [--view Z|G] [--set search|holdout|all|panel] [--boxes five|nine|search] [--serial]
 *
 * A preset is DEFAULT or a file of `out/presets/`, named without `.json` (`Z-1` for `out/presets/Z-1.json`).
 */
import { BOXES, NINE, type View } from './corpus.ts';
import { evaluate, scorecard, type Rec } from './evaluate.ts';
import { flag, loadGuzi } from './load.ts';
import { main, Pool } from './pool.ts';
import { print } from './report.ts';
import { asBaseline, baseline, baseStamp, corpus, items, preset, save, searchBoxes, type Base } from './store.ts';
import { DEFAULT } from '../../src/lib/graph.ts';
import type { Box } from './metrics.ts';

main(async () => {
	const [cmd, arg] = process.argv.slice(2);
	const c = corpus();
	if (cmd === 'corpus') {
		const ladders = c.z.filter((z) => z.ladders > 0).length;
		console.log(
			`Z: ${c.z.length} graphs, ${ladders} with a ladder; search ${c.zSearch.length}, hold-out ${c.zHoldout.length}`
		);
		console.log(`G: search ${c.gSearch.length}, hold-out ${c.gHoldout.length} trails`);
		console.log(`panel Z: ${c.zPanel.map((z) => z.name).join(' ')}`);
		console.log(`panel G: ${c.gPanel.map((g) => g.name).join(' ')}`);
		return;
	}
	const pool = new Pool();
	if (cmd === 'baseline') {
		const recs: Record<View, Rec[]> = { Z: [], G: [] };
		const zBoxes = [...BOXES.Z, ...NINE];
		recs.Z = await pool.evaluate(DEFAULT, c.z, zBoxes);
		recs.G = await pool.evaluate(DEFAULT, [...c.gSearch, ...c.gHoldout], BOXES.G);
		const all = asBaseline([...recs.Z, ...recs.G]);
		const search = new Set([...c.zSearch, ...c.gSearch].map((i) => i.id));
		const boxJ = { Z: {}, G: {} } as Base['boxJ'];
		for (const view of ['Z', 'G'] as View[]) {
			const five = new Set(BOXES[view].map((b) => b.name));
			const rs = recs[view].filter((r) => search.has(r.id) && five.has(r.box));
			const card = scorecard(view, DEFAULT, rs, all);
			for (const [b, s] of Object.entries(card.boxes)) boxJ[view][b] = s.J;
		}
		const base: Base = { stamp: baseStamp(c), recs: all, boxJ };
		save('baseline.json', base);
		for (const view of ['Z', 'G'] as View[]) {
			const five = new Set(BOXES[view].map((b) => b.name));
			const rs = recs[view].filter((r) => five.has(r.box));
			const its = view === 'Z' ? c.z : [...c.gSearch, ...c.gHoldout];
			print('DEFAULT', view, DEFAULT, scorecard(view, DEFAULT, rs, all), rs, all, its);
		}
		pool.close();
		return;
	}
	if (cmd === 'score') {
		const view = flag('view', 'Z') as View;
		const params = preset(arg ?? 'DEFAULT');
		const base = baseline(c);
		const its = items(c, view, flag('set', 'search'));
		const which = flag('boxes', 'five');
		const boxes: Box[] = which === 'nine' ? NINE : which === 'search' ? searchBoxes(view, base) : BOXES[view];
		let recs: Rec[];
		if (process.argv.includes('--serial')) {
			// one thread, nothing else running: the timings to hold against the runtime budget
			const guzi = loadGuzi();
			recs = boxes.flatMap((b) => its.map((it) => evaluate(guzi, params, it, b)));
		} else {
			recs = await pool.evaluate(params, its, boxes);
		}
		print(arg ?? 'DEFAULT', view, params, scorecard(view, params, recs, base.recs), recs, base.recs, its);
		pool.close();
		return;
	}
	throw new Error(`unknown command ${cmd}`);
});
