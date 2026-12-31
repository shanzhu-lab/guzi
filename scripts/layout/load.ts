/** The dataset as the app builds it, read from `data/`, and a seeded random source. */
import { readFileSync } from 'node:fs';
import {
	buildIndex,
	type Characters,
	type Guzi,
	type HistoricalList,
	type HskList,
	type Signifika
} from '../../src/lib/data.ts';

const read = (file: string) => JSON.parse(readFileSync(`data/${file}`, 'utf8'));

/** The index as `+layout.ts` builds it. Run from the root of the repository. */
export function loadGuzi(): Guzi {
	return buildIndex(
		read('characters.json') as Characters,
		read('signifika.json') as Signifika,
		read('hsk.json') as HskList,
		read('historical.json') as HistoricalList
	);
}

/** mulberry32: a small seeded generator, uniform on [0, 1). */
export function random(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export const pick = <T>(rand: () => number, xs: T[]): T => xs[Math.floor(rand() * xs.length)];

export function shuffle<T>(rand: () => number, xs: T[]): T[] {
	const out = [...xs];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

export function quantile(xs: number[], q: number): number {
	if (!xs.length) return NaN;
	const s = [...xs].sort((a, b) => a - b);
	const i = (s.length - 1) * q;
	const [lo, hi] = [Math.floor(i), Math.ceil(i)];
	return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** The value after `--name` on the command line. */
export const flag = (name: string, fallback: string) => {
	const i = process.argv.indexOf(`--${name}`);
	return i > 0 ? process.argv[i + 1] : fallback;
};
