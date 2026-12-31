/**
 * Cuts the builds of the data repositories to the files Guzi loads. `flake.nix` pins the builds
 * and runs this as its package `data`, which the dev shell copies into `data/`:
 *
 *     node scripts/data.ts <chars-guder> <chars-makemeahanzi> <chars-hsk> <dict-handedict> <licenses> <out>
 *
 * A cut selects from a build and never corrects it. A build of another schema, or one that lacks
 * what the cut needs, is an error.
 *
 * `credits/` holds what `/about` shows: the notice of each build, and the text of every license, of
 * which `<licenses>` has one for each SPDX identifier.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFromFile } from 'json-schema-to-typescript';
import type { Characters } from '../data/characters.d.ts';

/** What every JSON file of a data repository opens with. */
interface Meta {
	schema: number;
	source: string;
	license: string;
	notice: string;
}

/** `strokes.json` of chars-makemeahanzi, as far as the cut reads it. */
interface Hanzi {
	meta: Meta;
	characters: Record<string, { outline: string }[]>;
}

/** `hsk.json` of chars-hsk, as far as the cut reads it. */
interface Hsk {
	meta: Meta & { fetched: string };
	characters: Record<string, { reading?: string }>;
}

/** An entry as `src/lib/dict.ts` reads it: simplified, pinyin, senses, ID, Zipf frequency, and traditional where it differs. */
type Entry = [string, string, string[], string, number, string?];

/** The schema version of the builds this script reads. */
const SCHEMA = 1;

/** The day the cut of the stroke outlines last changed, which the Arphic Public License asks a changed file to name. */
const STROKES_CHANGED = '2026-12-30';

/** The reading levels of the syllabus as `src/lib/data.ts` counts them, the band 7–9 as 7. */
const LEVELS: Record<string, number> = { '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7-9': 7 };

/** How many of the words a character is in view Z lists, the most frequent. */
const WORDS = 10;

/** The licenses of the drawings in `static/historical/`, which no build carries. */
const DRAWINGS = ['CC0-1.0', 'CC-BY-SA-3.0', 'CC-BY-SA-4.0', 'OGDL-Taiwan-1.0'];

const HANDEDICT = {
	source: 'https://github.com/shanzhu-lab/dict-handedict',
	site: 'https://handedict.zydeo.net/',
	license: 'CC BY-SA 4.0',
	licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.de'
};

const HANDEDICT_CUT =
	'Geändert von Guzi (scripts/data.ts): Die Einträge stehen als JSON, ihre Bedeutungen sind an den Schrägstrichen ' +
	'getrennt, und die traditionelle Schreibung fehlt, wo sie der vereinfachten gleicht.';

const HANDEDICT_ZEICHEN_CUT =
	`${HANDEDICT_CUT} Zu jedem Zeichen aus Andreas Guders Etymographien sind nur die ${WORDS} häufigsten Wörter ` +
	'enthalten, in denen es vorkommt, und deren Anzahl.';

function fail(message: string): never {
	throw new Error(`data.ts: ${message}`);
}

function readBuild<T extends { meta: { schema: number } }>(path: string): T {
	const build = JSON.parse(readFileSync(path, 'utf8')) as T;
	if (build.meta?.schema !== SCHEMA) fail(`${path}: Guzi reads schema ${SCHEMA} only`);
	return build;
}

/** The outlines view Z draws, by rank: of each character, its traditional form and the other forms its parts stand in. */
function cutStrokes({ characters }: Characters, hanzi: Hanzi) {
	const outlines = (glyph: string) => hanzi.characters[glyph]?.map((stroke) => stroke.outline) ?? null;
	const strokes = characters.map(({ rank, char, traditional, strokesIn }) => {
		const long = traditional ? outlines(traditional) : null;
		const others = Object.keys(strokesIn ?? {}).map((glyph) => [
			glyph,
			outlines(glyph) ?? fail(`no outlines of ${glyph}, which ${char} names`)
		]);
		return [
			rank,
			{
				char,
				strokes: outlines(char),
				...(strokesIn && { in: Object.fromEntries(others) }),
				...(long && { long: { char: traditional, strokes: long } })
			}
		];
	});
	return {
		notice:
			`${hanzi.meta.notice} Changed by Guzi (scripts/data.ts) on ${STROKES_CHANGED}: only the glyphs of the ` +
			"characters of Andreas Guder's Etymographien, their traditional forms and the other forms his prose " +
			'describes are kept, keyed by frequency rank (a traditional form under `long` beside its character, the ' +
			'others under `in`), and the medians are left out. The text of the license is ARPHICPL.TXT.',
		strokes: Object.fromEntries(strokes)
	};
}

/** The level at which each character of the HSK is read. */
function cutHsk({ meta, characters }: Hsk) {
	const levels = Object.entries(characters).flatMap(([char, { reading }]) =>
		reading === undefined ? [] : [[char, LEVELS[reading] ?? fail(`${char} has the unknown HSK level ${reading}`)]]
	);
	return {
		meta: {
			source: meta.source,
			fetched: meta.fetched,
			license: meta.license,
			notice: `${meta.notice} Changed by Guzi (scripts/data.ts): only the reading levels are kept, and the band 7 to 9 is written as 7.`
		},
		levels: Object.fromEntries(levels)
	};
}

/** The credits and the entries of a build of a `dict-` repository, in the order it has them. */
function readDict(path: string): { credits: string; entries: Entry[] } {
	const text = readFileSync(path, 'utf8');
	const end = text.indexOf('\n\n');
	const [version, ...credits] = text.slice(0, end).split('\n');
	if (version !== `#! schema=${SCHEMA}`) fail(`${path}: Guzi reads schema ${SCHEMA} only`);
	const lines = text
		.slice(end + 2)
		.trimEnd()
		.split('\n');
	const entries: Entry[] = [];
	for (let i = 0; i < lines.length; i += 2) {
		const [, id, zipf] = /^# (\S+) (\d+\.\d+)$/.exec(lines[i]) ?? fail(`${path}: no ID and frequency in ${lines[i]}`);
		const [, traditional, simplified, pinyin, senses] =
			/^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/$/.exec(lines[i + 1] ?? '') ?? fail(`${path}: no entry under ${lines[i]}`);
		const entry: Entry = [simplified, pinyin, senses.split('/').filter((s) => s.trim()), id, Number(zipf)];
		if (traditional !== simplified) entry.push(traditional);
		entries.push(entry);
	}
	return { credits: credits.map((line) => line.replace(/^# ?/, '')).join('\n'), entries };
}

/**
 * The most frequent words each character is in, by rank, with the count of all of them. A word
 * counts in either glyph, so 后 has the words of 後, and one with several entries counts once.
 */
function cutWords({ characters }: Characters, entries: Entry[]) {
	const words = new Map(characters.map(({ char }) => [char, new Map<string, Entry>()]));
	for (const entry of entries) {
		const [simplified, , , , , traditional = simplified] = entry;
		if ([...simplified].length === 1) continue;
		for (const glyph of new Set(simplified + traditional)) {
			const of = words.get(glyph);
			if (of && !of.has(simplified)) of.set(simplified, entry);
		}
	}
	return Object.fromEntries(
		characters.map(({ rank, char }) => {
			const of = [...words.get(char)!.values()];
			return [rank, { words: of.slice(0, WORDS), count: of.length }];
		})
	);
}

const [guder, makemeahanzi, hsk, handedict, licenses, out, ...rest] = process.argv.slice(2);
if (!out || rest.length) fail('takes the four builds, the license texts and the folder to write to');
for (const folder of ['notices', 'licenses']) mkdirSync(join(out, 'credits', folder), { recursive: true });
const write = (name: string, value: unknown) => writeFileSync(join(out, name), JSON.stringify(value) + '\n');

const characters = readBuild<Characters>(join(guder, 'characters.json'));
readBuild(join(guder, 'signifika.json'));
for (const name of ['characters', 'signifika']) {
	copyFileSync(join(guder, `${name}.json`), join(out, `${name}.json`));
	const types = await compileFromFile(join(guder, 'schema', `${name}.schema.json`), {
		bannerComment: `/** The types of \`${name}.json\`, written by \`scripts/data.ts\` from the JSON Schema of chars-guder. */`
	});
	writeFileSync(join(out, `${name}.d.ts`), types);
}

write('strokes.json', cutStrokes(characters, readBuild<Hanzi>(join(makemeahanzi, 'strokes.json'))));
write('hsk.json', cutHsk(readBuild<Hsk>(join(hsk, 'hsk.json'))));

const { credits, entries } = readDict(join(handedict, 'dict-handedict.u8'));
if (!credits.includes(`Lizenz: ${HANDEDICT.license}\n`)) fail(`dict-handedict is no longer under ${HANDEDICT.license}`);
const meta = { ...HANDEDICT, count: entries.length };
write('handedict.json', { notice: `${credits}\n${HANDEDICT_CUT}`, meta, entries });
write('handedict-zeichen.json', {
	notice: `${credits}\n${HANDEDICT_ZEICHEN_CUT}`,
	meta,
	zeichen: cutWords(characters, entries)
});

const copy = (from: string, folder: string, name: string) =>
	writeFileSync(join(out, 'credits', folder, name), readFileSync(from));
const builds = {
	'chars-guder': guder,
	'chars-makemeahanzi': makemeahanzi,
	'chars-hsk': hsk,
	'dict-handedict': handedict
};
for (const [name, build] of Object.entries(builds)) {
	copy(join(build, 'NOTICE.md'), 'notices', `${name}.md`);
	for (const text of readdirSync(join(build, 'LICENSES'))) copy(join(build, 'LICENSES', text), 'licenses', text);
}
for (const id of DRAWINGS) copy(join(licenses, `${id}.txt`), 'licenses', `${id}.txt`);
