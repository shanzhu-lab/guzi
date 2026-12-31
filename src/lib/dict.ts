/**
 * HanDeDict, the Chinese-German dictionary, for views D and Z. See `data/README.md`.
 *
 * The files are hashed build assets, fetched the first time they are needed: the whole
 * dictionary by view D, the digest of each listed character by view Z.
 */
import dictUrl from '../../data/handedict.json?url';
import digestUrl from '../../data/handedict-zeichen.json?url';
import { CJK } from './data';
import { fold } from './search';

/**
 * One entry: the simplified glyphs, the pinyin with tone numbers, the senses, its ID on
 * HanDeDict's site, the traditional glyphs where they differ.
 */
/** The Zipf frequency is wordfreq's: the base-10 log of the word's count per billion words, 0 where unknown. */
export type DictEntry = [
	simplified: string,
	pinyin: string,
	senses: string[],
	id: string,
	zipf: number,
	traditional?: string
];

export interface DictMeta {
	source: string;
	site: string;
	license: string;
	licenseUrl: string;
	count: number;
}

/** A listed character in HanDeDict: the most frequent of the words it is in. */
export interface Digest {
	words: DictEntry[];
	/** How many words it is in, all told. */
	count: number;
}

interface DictFile {
	notice: string;
	meta: DictMeta;
	/** The most frequent word first, after wordfreq, among equals in the order of dict-handedict. */
	entries: DictEntry[];
}

interface DigestFile {
	notice: string;
	meta: DictMeta;
	zeichen: Record<string, Digest>;
}

interface Doc {
	e: DictEntry;
	/** Toneless pinyin, the syllables run together ("xiangsheng") and apart ("xiang sheng"), and with its tone numbers ("xiang3sheng1"). */
	py: string;
	pySyl: string;
	pyNum: string;
	/**
	 * Each sense up to its examples, folded, the word class it closes with left off, and the
	 * alternatives it lists („gut; schön“), without what they say in brackets. A sense that only
	 * spells the reading out (水's „Shui“, the family name) is left out, as it is no German.
	 */
	senses: { head: string; alts: string[]; name: boolean }[];
	/** The heads, one to a line, to see quickly whether a word is there at all. */
	all: string;
	examples: string;
}

export interface Dictionary {
	meta: DictMeta;
	docs: Doc[];
}

const load = <T>(url: string) =>
	fetch(url)
		.then((r) => (r.ok ? (r.json() as Promise<T>) : null))
		.catch(() => null);

let file: Promise<DictFile | null> | null = null;
let dictionary: Promise<Dictionary | null> | null = null;
let digests: Promise<DigestFile | null> | null = null;

/** The file as it is, for a lookup that needs no search. */
function loadFile(): Promise<DictFile | null> {
	file ??= load<DictFile>(dictUrl).then((f) => {
		// another try on the next visit, which may have the network
		if (!f) file = null;
		return f;
	});
	return file;
}

/** The whole dictionary, searchable; null where it could not be loaded. */
export function loadDictionary(): Promise<Dictionary | null> {
	dictionary ??= loadFile().then((f) => {
		if (!f) {
			dictionary = null;
			return null;
		}
		return { meta: f.meta, docs: f.entries.map(docOf) };
	});
	return dictionary;
}

/**
 * The entry of the word these glyphs spell, simplified or traditional, for view E's title: the
 * first in the file that is more than a name. Null where HanDeDict has no such word.
 */
export async function wordOf(glyphs: string): Promise<DictEntry | null> {
	const f = await loadFile();
	const words = f?.entries.filter(([simp, , , , , trad]) => simp === glyphs || trad === glyphs) ?? [];
	const named = (e: DictEntry) =>
		e[2].every(
			(raw) =>
				!!senseOf(raw)
					.tag?.split(',')
					.some((t) => NAME_TAGS.has(t.trim()))
		);
	return words.find((e) => !named(e)) ?? words[0] ?? null;
}

/** The page of HanDeDict's site that edits the entry of this ID. */
export const editUrl = (meta: DictMeta, id: string) => new URL(`de/edit/existing/${id}`, meta.site).href;

/** The entries of the character at `rank` and the words it is in; null where there are none. */
export async function digestOf(rank: number): Promise<{ meta: DictMeta; digest: Digest } | null> {
	digests ??= load<DigestFile>(digestUrl).then((file) => {
		if (!file) digests = null;
		return file;
	});
	const file = await digests;
	const digest = file?.zeichen[rank];
	return file && digest ? { meta: file.meta, digest } : null;
}

function docOf(e: DictEntry): Doc {
	const parsed = e[2].map(senseOf);
	const syllables = fold(e[1]).split(/\s+/);
	const py = syllables.join('').replace(/[^a-z]/g, '');
	const senses = parsed
		.map((s) => ({ head: fold(s.text), tag: s.tag }))
		.filter(({ head }) => head.replace(/[^a-z]/g, '') !== py)
		.map(({ head, tag }) => ({
			head,
			alts: head
				.replace(/\([^()]*\)/g, '')
				.split(/[;,]/)
				.map((a) => a.trim().replace(/\s+/g, ' '))
				.filter(Boolean),
			name: !!tag?.split(',').some((t) => NAME_TAGS.has(t.trim()))
		}));
	return {
		e,
		py,
		pySyl: syllables
			.map((p) => p.replace(/[^a-z]/g, ''))
			.filter(Boolean)
			.join(' '),
		pyNum: syllables.join('').replace(/[^a-z0-9]/g, ''),
		senses,
		all: senses.map((s) => s.head).join('\n'),
		examples: fold(parsed.flatMap((s) => s.examples.map((x) => x.de)).join('\n'))
	};
}

export interface Example {
	/** The example in simplified glyphs. */
	zh: string;
	de: string;
}

/** A sense as HanDeDict writes it: „gut; schön (Adj); Bsp.: 好天氣 好天气 -- schönes Wetter“. */
export interface Sense {
	text: string;
	/** The word class and field it closes with: „Adj“, „S, Chem“, „Eig, Geo“. */
	tag: string | null;
	examples: Example[];
}

// a tag is a list of short labels („S, Chem“) or years („Eig, Pers, 406 - 477“), never a phrase
const TAG = /\s*\(([^()]+)\)$/;
const LABEL = /^(?:[\p{L}.]+|[\d\s–-]+)$/u;

export function senseOf(raw: string): Sense {
	const [head, ...rest] = raw.split(/;?\s*Bsp\.:\s*/);
	const m = head.match(TAG);
	const tagged = m && m.index! > 0 && m[1].split(',').every((p) => LABEL.test(p.trim()));
	const examples = rest.map((x) => {
		const [zh, ...de] = x.split(' -- ');
		// the example in both scripts, traditional first: „好天氣 好天气“
		const both = zh.trim().split(' ');
		return { zh: both.length === 2 ? both[1] : zh.trim(), de: de.join(' -- ').trim() };
	});
	return {
		text: tagged ? head.slice(0, m.index).trim() : head.trim(),
		tag: tagged ? m[1].trim() : null,
		examples
	};
}

const MARKS = ['̄', '́', '̌', '̀'];

/** One syllable with its tone number („xiang3“) in tone marks („xiǎng“); anything else as it is. */
function marked(syllable: string): string {
	const m = syllable.match(/^([a-zü]+)([1-5])$/i);
	if (!m) return syllable;
	const [, letters, tone] = m;
	if (tone === '5') return letters;
	// on a or e, on the o of ou, else on the last vowel
	const lower = letters.toLowerCase();
	const at = /[ae]/.test(lower)
		? lower.search(/[ae]/)
		: lower.includes('ou')
			? lower.indexOf('o')
			: Math.max(...[...'iouü'].map((v) => lower.lastIndexOf(v)));
	if (at < 0) return letters;
	return (letters.slice(0, at + 1) + MARKS[Number(tone) - 1] + letters.slice(at + 1)).normalize('NFC');
}

/**
 * HanDeDict's pinyin („xiang3 sheng1“) as a word is written: in tone marks, the syllables run
 * together („xiǎngshēng“), with an apostrophe where a syllable starts on a vowel („Xī'ān“), and
 * the r of erhua joined to its syllable („huàr“). Whatever is no syllable (a Latin letter, a
 * digit, ·) stands apart. So do the syllables of a phrase of more than four („lǎo shì jiàn zhù
 * zhù fáng“), which run together would be hard to read, and HanDeDict does not mark where its
 * words break.
 */
export function pinyinOf(numbered: string): string {
	const tokens = numbered.split(/\s+/).filter(Boolean);
	const apart = tokens.filter((t) => /^[a-zü]+[1-5]$/i.test(t) && !/^r5$/i.test(t)).length > 4;
	let out = '';
	let joined = false;
	for (const token of tokens) {
		const syllable = /^[a-zü]+[1-5]$/i.test(token);
		const text = marked(token);
		if (syllable && /^r5$/i.test(token) && joined) out += 'r';
		else if (syllable && joined && !apart) out += (/^[aeo]/i.test(token) ? "'" : '') + text;
		else out += (out ? ' ' : '') + text;
		joined = syllable;
	}
	return out;
}

/**
 * The reading of each glyph of a word, to set over it: one syllable to a glyph, in tone marks,
 * and nothing over what is no syllable (a Latin letter, a digit, ·). Null where the syllables do
 * not go one to a glyph, as in a handful of HanDeDict's entries.
 */
export function readingsOf(word: string, numbered: string): string[] | null {
	const tokens = numbered.split(/\s+/).filter(Boolean);
	if (tokens.length !== [...word].length) return null;
	return tokens.map((t) => (/^[a-zü]+[1-5]$/i.test(t) ? marked(t) : ''));
}

const NO_MATCH = Infinity;

/** The tags of a name, of a place, a person, a family, a company, as HanDeDict writes them. */
const NAME_TAGS = new Set(['Eig', 'Geo', 'Pers', 'Fam', 'Vorn', 'Org']);

/** Whether `t` stands in `s` as a word of its own, or (`prefix`) as the start of one. */
function hasWord(s: string, t: string, prefix = false): boolean {
	for (let at = s.indexOf(t); at >= 0; at = s.indexOf(t, at + 1)) {
		const before = at === 0 || !/[a-z0-9]/.test(s[at - 1]);
		const end = at + t.length;
		const after = end === s.length || !/[a-z0-9]/.test(s[end]);
		if (before && (after || prefix)) return true;
	}
	return false;
}

/** How well one German word of the query fits the entry, lower is better. */
function scoreWord(doc: Doc, t: string): number {
	if (!doc.all.includes(t)) return t.length >= 3 && doc.examples.includes(t) ? 9 : NO_MATCH;
	const first = doc.senses.findIndex((s) => hasWord(s.head, t));
	if (first === 0) return 2;
	if (first > 0) return 3;
	if (doc.senses.some((s) => hasWord(s.head, t, true))) return 5;
	return t.length >= 3 ? 7 : NO_MATCH;
}

/**
 * How well the German of the query fits: best where it is one of the alternatives a sense
 * lists, all of it („gut“ for 好's „gut; schön“), in the first sense more than in a later one
 * or in a name, which is often only the reading spelled out (浉 is the river „Shi“).
 * Else every word of it must stand somewhere.
 */
function scoreGerman(doc: Doc, words: string[]): number {
	const whole = words.join(' ');
	const at = doc.senses.findIndex((s) => s.alts.includes(whole));
	if (at >= 0) return at === 0 && !doc.senses[0].name ? 0 : 1;
	let score = 0;
	for (const t of words) {
		score += scoreWord(doc, t);
		if (score === NO_MATCH) break;
	}
	return score;
}

/** The query as pinyin, folded, „lv“ for „lü“. */
interface Pinyin {
	text: string;
	/** Which of the entry's spellings to hold it against: tone numbers, syllables apart, run together. */
	against: 'pyNum' | 'pySyl' | 'py';
}

/** Null where the query cannot be pinyin. */
function pinyinOfQuery(q: string): Pinyin | null {
	const f = fold(q).trim();
	if (!/^[a-z1-5' ]+$/.test(f)) return null;
	// „lv“ is the usual keyboard spelling of „lü“
	const u = f.replace(/v/g, 'u');
	if (/\d/.test(u)) return { text: u.replace(/[' ]/g, ''), against: 'pyNum' };
	if (/[' ]/.test(u)) return { text: u.replace(/'/g, ' ').replace(/\s+/g, ' '), against: 'pySyl' };
	return { text: u, against: 'py' };
}

/** Whether the pinyin of the query stands in the entry's from the start of a syllable on: „laoshi“ in 大学老师. */
function hasSyllables(doc: Doc, pinyin: Pinyin): boolean {
	const own = doc[pinyin.against];
	for (let at = own.indexOf(pinyin.text); at >= 0; at = own.indexOf(pinyin.text, at + 1)) {
		if (pinyin.against === 'pySyl' && own[at - 1] === ' ') return true;
		if (pinyin.against === 'pyNum' && /\d/.test(own[at - 1])) return true;
		if (pinyin.against === 'py') {
			let start = 0;
			for (const s of doc.pySyl.split(' ')) {
				if (start >= at) break;
				start += s.length;
			}
			if (start === at) return true;
		}
	}
	return false;
}

function scoreDoc(doc: Doc, query: string, words: string[], pinyin: Pinyin | null): number {
	const [simp, , , , , trad] = doc.e;
	if (CJK.test(query)) {
		const glyphs = query.replace(/\s+/g, '');
		if (simp === glyphs || trad === glyphs) return 0;
		if (simp.startsWith(glyphs) || trad?.startsWith(glyphs)) return 1;
		return simp.includes(glyphs) || trad?.includes(glyphs) ? 2 : NO_MATCH;
	}
	let best = NO_MATCH;
	if (pinyin) {
		const own = doc[pinyin.against];
		if (own === pinyin.text) best = 1;
		else if (pinyin.text.length >= 2 && own.startsWith(pinyin.text)) best = 4;
		else if (pinyin.text.length >= 2 && hasSyllables(doc, pinyin)) best = 6;
	}
	return Math.min(best, scoreGerman(doc, words));
}

/**
 * The entries that fit the query, the best first, among equals in the order of the file, which
 * has the more frequent word first: glyphs (simplified or traditional, the word itself before those that
 * begin with it), pinyin with or without tone numbers, run together or not („xiangsheng“,
 * „xiang3 sheng1“, „xi an“ for 西安 and not 现, „lv“ for „lü“), the word itself before those
 * that begin with it and those that hold it, or German, every word of it.
 */
export function searchDictionary(dict: Dictionary, query: string): DictEntry[] {
	const q = query.trim();
	if (!q) return [];
	const words = fold(q)
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
	const pinyin = pinyinOfQuery(q);
	if (!words.length && !CJK.test(q)) return [];
	const hits: { e: DictEntry; score: number; i: number }[] = [];
	dict.docs.forEach((doc, i) => {
		const score = scoreDoc(doc, q, words, pinyin);
		if (score !== NO_MATCH) hits.push({ e: doc.e, score, i });
	});
	hits.sort((a, b) => a.score - b.score || a.i - b.i);
	return hits.map((h) => h.e);
}
