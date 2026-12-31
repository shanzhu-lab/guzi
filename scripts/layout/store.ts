/** What the runs keep between them, under `scripts/layout/out/` — never committed. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { DEFAULT, type LayoutParams } from '../../src/lib/graph.ts';
import {
	apartFrom,
	gCorpus,
	gPanel,
	zCorpus,
	zPanel,
	zSample,
	type GItem,
	type Item,
	type View,
	type ZItem,
	BOXES
} from './corpus.ts';
import { key, type Baseline, type Rec } from './evaluate.ts';
import { loadGuzi } from './load.ts';
import type { Box } from './metrics.ts';
import { fromJSON, toJSON } from './space.ts';

export const OUT = 'scripts/layout/out';

export function save(name: string, data: unknown) {
	mkdirSync(`${OUT}/${name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : ''}`, { recursive: true });
	// written aside and moved into place: a run cut short mid-write leaves the last whole file
	writeFileSync(`${OUT}/${name}.tmp`, typeof data === 'string' ? data : toJSON(data));
	renameSync(`${OUT}/${name}.tmp`, `${OUT}/${name}`);
}

/** Where the small reports of a run are kept and committed: scores, never the records behind them. */
export const RESULTS = 'scripts/layout/results';

/** A report, to `out/` and to the results that are kept. */
export function record(name: string, text: string) {
	save(name, text);
	mkdirSync(RESULTS, { recursive: true });
	writeFileSync(`${RESULTS}/${name}`, text + '\n');
}

export const drop = (name: string) => rmSync(`${OUT}/${name}`, { force: true });
export const has = (name: string) => existsSync(`${OUT}/${name}`);
export const load = <T>(name: string): T => fromJSON<T>(readFileSync(`${OUT}/${name}`, 'utf8'));

/** A fingerprint of files, and of whatever else a kept result depends on. */
function stamp(files: string[], ...more: unknown[]): string {
	const h = createHash('sha256');
	for (const f of files) h.update(readFileSync(f));
	for (const m of more) h.update(toJSON(m));
	return h.digest('hex').slice(0, 16);
}

const DATA = ['data/characters.json', 'data/signifika.json', 'data/hsk.json'];
const CODE = ['src/lib/graph.ts', 'src/lib/data.ts'];

export interface Corpus {
	/** Of the dataset the corpora were drawn from. */
	stamp: string;
	z: ZItem[];
	zSearch: ZItem[];
	zHoldout: ZItem[];
	gSearch: GItem[];
	gHoldout: GItem[];
	zPanel: ZItem[];
	gPanel: GItem[];
}

/** The corpora, drawn once and kept, so every run sees the same graphs. */
export function corpus(): Corpus {
	if (has('corpus.json')) {
		const c = load<Corpus>('corpus.json');
		if (c.stamp !== stamp(DATA))
			throw new Error(`${OUT}/corpus.json was drawn from other data: delete it and baseline.json, and start over`);
		return c;
	}
	const guzi = loadGuzi();
	const z = zCorpus(guzi);
	const { search, holdout } = zSample(z);
	const gSearch = gCorpus(guzi, 500, 1);
	const c: Corpus = {
		stamp: stamp(DATA),
		z,
		zSearch: search,
		zHoldout: holdout,
		gSearch,
		gHoldout: apartFrom(gCorpus(guzi, 500, 2), gSearch),
		zPanel: zPanel(z),
		gPanel: gPanel(guzi, gSearch)
	};
	save('corpus.json', c);
	return c;
}

/** A named set of items of a view: the search sample, the hold-out, all of them, or the panel. */
export function items(c: Corpus, view: View, set: string, limit?: number): Item[] {
	const pick: Record<string, Item[]> =
		view === 'Z'
			? { search: c.zSearch, holdout: c.zHoldout, all: c.z, panel: c.zPanel }
			: { search: c.gSearch, holdout: c.gHoldout, all: [...c.gSearch, ...c.gHoldout], panel: c.gPanel };
	if (!pick[set]) throw new Error(`no set ${set}`);
	return limit ? pick[set].slice(0, limit) : pick[set];
}

export interface Base {
	/** Of the corpora, the layout code and DEFAULT, as they were when it was scored. */
	stamp: string;
	recs: Baseline;
	/** J of DEFAULT per box, on the search set. */
	boxJ: Record<View, Record<string, number>>;
}

/** What a baseline depends on: it is stale once the corpora, the layout or DEFAULT have changed. */
export const baseStamp = (c: Corpus) => stamp(CODE, c.stamp, DEFAULT);

export function baseline(c: Corpus): Base {
	if (!has('baseline.json')) throw new Error('no baseline yet: run `run.mjs baseline` first');
	const base = load<Base>('baseline.json');
	if (base.stamp !== baseStamp(c))
		throw new Error(
			`${OUT}/baseline.json is older than graph.ts, data.ts or the corpora: run \`run.mjs baseline\` again`
		);
	return base;
}

export const asBaseline = (recs: Rec[]): Baseline =>
	Object.fromEntries(
		recs.map((r) => [key(r), { crossWeight: r.crossWeight, moved: r.moved, rest: r.rest, work: r.work }])
	);

/**
 * The boxes the search runs on: the first three of the view, plus the one of the other two in
 * which DEFAULT does worst.
 */
export function searchBoxes(view: View, base: Base): Box[] {
	const [a, b, c, ...rest] = BOXES[view];
	const worst = rest.reduce((x, y) => ((base.boxJ[view][y.name] ?? 0) > (base.boxJ[view][x.name] ?? 0) ? y : x));
	return [a, b, c, worst];
}

/** A preset from a file of `out/`, or DEFAULT. */
export function preset(name: string): LayoutParams {
	if (name === 'DEFAULT') return DEFAULT;
	const p = load<LayoutParams | { params: LayoutParams }>(name.endsWith('.json') ? name : `presets/${name}.json`);
	return 'params' in p ? p.params : p;
}
