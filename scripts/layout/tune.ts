/**
 * A quick sweep of candidate presets for view G, scored on the fixed panel and on a long, sifted
 * picture of the kind `?z=` really carries. Not the search of the plan — a hand-tune with numbers.
 */
import { explore, readTrail, sift, DEFAULT, type LayoutParams } from '../../src/lib/graph.ts';
import { BOXES } from './corpus.ts';
import { scorecard } from './evaluate.ts';
import { loadGuzi, mean } from './load.ts';
import * as m from './metrics.ts';
import { main, Pool } from './pool.ts';
import { baseline, corpus, items } from './store.ts';

/** The address the reader complained about: nine steps, mentions left out everywhere. */
const HARD = '1128ve,883e,880e,1592e,2229e,1430e,409e,1695e,1383e';

const centre = (x: number, y: number, aspect = 0.675) => ({ x, y, aspect });
const CANDIDATES: Record<string, LayoutParams> = {
	DEFAULT,
	C: { ...DEFAULT, centre: centre(0.08, 0.2), charge: { strength: -380, distanceMax: 1200 } },
	C1: { ...DEFAULT, centre: centre(0.07, 0.18), charge: { strength: -380, distanceMax: 1300 } },
	C2: { ...DEFAULT, centre: centre(0.09, 0.22), charge: { strength: -380, distanceMax: 1100 } },
	C3: { ...DEFAULT, collide: 37, centre: centre(0.08, 0.2), charge: { strength: -380, distanceMax: 1200 } },
	C4: { ...DEFAULT, collide: 40, centre: centre(0.08, 0.2), charge: { strength: -380, distanceMax: 1200 } },
	C5: { ...DEFAULT, collide: 37, centre: centre(0.08, 0.22, 1), charge: { strength: -380, distanceMax: 1200 } },
	C6: { ...DEFAULT, collide: 40, centre: centre(0.09, 0.24, 1), charge: { strength: -440, distanceMax: 1000 } }
};

/** The hard picture in one box: what the reader sees, once `RefGraph` has fitted it. */
function hard(guzi: ReturnType<typeof loadGuzi>, params: LayoutParams, box: m.Box) {
	const addr = readTrail(guzi, HARD);
	const g = sift(guzi, explore(guzi, addr.trail, { aspect: box.step, params }), addr.filters);
	const leg = m.legibility(g, box);
	const xs = g.nodes.map((n) => n.x);
	const ys = g.nodes.map((n) => n.y);
	const [bw, bh] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
	const short = Math.max((bw + 72) / box.step, bh + 72, 300 / Math.min(box.step, 1));
	const fill = (100 * g.nodes.length * Math.PI * m.R ** 2) / (short * box.step * short);
	return { px: leg.px, score: leg.score, fill, over: m.overNode(g), cross: m.crossings(g).count, bw, bh };
}

main(async () => {
	const guzi = loadGuzi();
	const c = corpus();
	const base = baseline(c);
	const pool = new Pool();
	const panel = items(c, 'G', 'panel');
	const boxes = BOXES.G;
	const laptop = boxes.find((b) => b.name === 'laptop')!;
	const tablet = boxes.find((b) => b.name === 'tablet')!;
	console.log(`panel: ${panel.length} trails × ${boxes.length} boxes\n`);
	console.log(
		['preset'.padEnd(9), 'J', 'legib', 'over', 'cross', 'ladder', '│', 'hard px', 'fill', 'over', 'cross', 'bbox'].join(
			'  '
		)
	);
	for (const [name, params] of Object.entries(CANDIDATES)) {
		const card = scorecard('G', params, await pool.evaluate(params, panel, boxes), base.recs);
		const bs = Object.values(card.boxes);
		const legib = mean(bs.flatMap((b) => (b.measures.legibility ? [b.measures.legibility.mean] : [])));
		const over = mean(bs.map((b) => b.measures.over!.mean));
		const cross = mean(bs.map((b) => b.measures.crossings!.mean));
		const lad = mean(bs.flatMap((b) => (b.measures.ladder ? [b.measures.ladder.mean] : [])));
		const h = hard(guzi, params, laptop);
		const t = hard(guzi, params, tablet);
		console.log(
			[
				name.padEnd(9),
				card.J.toFixed(3),
				legib.toFixed(3),
				over.toFixed(3),
				cross.toFixed(3),
				lad.toFixed(3),
				'│',
				`${h.px.toFixed(1)}/${t.px.toFixed(1)}`.padStart(9),
				`${h.fill.toFixed(1)}%`.padStart(6),
				String(h.over).padStart(4),
				String(h.cross).padStart(5),
				`${h.bw.toFixed(0)}×${h.bh.toFixed(0)}`.padStart(10)
			].join('  ')
		);
	}
	pool.close();
});
