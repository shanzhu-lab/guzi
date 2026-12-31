/**
 * Client-side search over glyph, rank, pinyin and German meaning.
 *
 * Every query token must match an entry (AND). Each token is scored by the best
 * field it hits — lower is better — and ties fall back to frequency rank, so the
 * common character wins among equals.
 */
import { CJK, type Character, type Guzi } from './data';

interface Doc {
	c: Character;
	/** Toneless pinyin ("xiang") and tone-numbered pinyin ("xiang3"). */
	py: string[];
	pyNum: string[];
	glossWords: string[];
	gloss: string;
	text: string;
}

export interface SearchIndex {
	docs: Doc[];
}

const TONES: Record<string, number> = {};
for (const [tone, marks] of ['āēīōūǖ', 'áéíóúǘń', 'ǎěǐǒǔǚň', 'àèìòùǜǹ'].entries()) {
	for (const ch of marks) TONES[ch] = tone + 1;
}

/** Lowercase, strip diacritics (tones and umlauts alike), ß → ss. */
export function fold(s: string): string {
	return s
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f\u00b7]/g, '')
		.replace(/ß/g, 'ss');
}

function toneOf(pinyin: string): number {
	for (const ch of pinyin.normalize('NFC')) if (TONES[ch]) return TONES[ch];
	return 5;
}

export function buildSearchIndex(guzi: Guzi): SearchIndex {
	return {
		docs: guzi.characters.map((c) => {
			const gloss = fold(c.readings.map((r) => r.gloss ?? '').join(' '));
			return {
				c,
				py: c.pinyin.map(fold),
				pyNum: c.pinyin.map((p) => fold(p) + toneOf(p)),
				glossWords: gloss.split(/[^a-z0-9]+/).filter(Boolean),
				gloss,
				text: fold(c.text)
			};
		})
	};
}

/** True if `a` and `b` are within `max` edits (insert / delete / substitute / transpose). */
function within(a: string, b: string, max: number): boolean {
	if (Math.abs(a.length - b.length) > max) return false;
	let prev2: number[] = [];
	let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const cur = [i];
		let best = i;
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				v = Math.min(v, prev2[j - 2] + 1);
			}
			cur.push(v);
			best = Math.min(best, v);
		}
		if (best > max) return false;
		prev2 = prev;
		prev = cur;
	}
	return prev[b.length] <= max;
}

const NO_MATCH = Infinity;

function scoreToken(doc: Doc, token: string): number {
	const { c } = doc;

	if (CJK.test(token)) {
		// every glyph of the token must be the headword or occur in the prose
		let score = 0;
		for (const glyph of token) {
			if (!CJK.test(glyph)) continue;
			if (glyph === c.char) score += 0;
			else if (glyph === c.traditional) score += 1;
			else if (c.text.includes(glyph)) score += 8;
			else return NO_MATCH;
		}
		return score;
	}

	if (/^\d+$/.test(token)) {
		const rank = String(c.rank);
		if (rank === token) return 0;
		return rank.startsWith(token) ? 6 : NO_MATCH;
	}

	const t = fold(token).replace(/v/g, 'u'); // "lv" is the usual keyboard spelling of "lü"
	if (!t) return 0;

	if (/^[a-z]+[1-5]$/.test(t)) return doc.pyNum.includes(t) ? 1 : NO_MATCH;

	if (doc.py.includes(t)) return 1;
	if (doc.glossWords.includes(t)) return 2;
	if (doc.glossWords.some((w) => w.startsWith(t))) return 3;
	if (doc.py.some((p) => p.startsWith(t))) return 4;
	if (t.length >= 3 && doc.gloss.includes(t)) return 5;
	if (t.length >= 4) {
		const max = t.length >= 8 ? 2 : 1;
		if (doc.glossWords.some((w) => within(t, w, max))) return 7;
	}
	if (t.length >= 3 && doc.text.includes(t)) return 9;
	return NO_MATCH;
}

export function search(index: SearchIndex, query: string): Character[] {
	// "Nr.503" / "nr 503" are just the rank
	const tokens = query
		.replace(/nr[.,]?\s*(?=\d)/gi, '')
		.split(/[\s,;/]+/)
		.filter(Boolean);
	if (!tokens.length) return index.docs.map((d) => d.c);

	const hits: { c: Character; score: number }[] = [];
	for (const doc of index.docs) {
		let score = 0;
		for (const token of tokens) {
			score += scoreToken(doc, token);
			if (score === NO_MATCH) break;
		}
		if (score !== NO_MATCH) hits.push({ c: doc.c, score });
	}
	hits.sort((a, b) => a.score - b.score || a.c.rank - b.c.rank);
	return hits.map((h) => h.c);
}
