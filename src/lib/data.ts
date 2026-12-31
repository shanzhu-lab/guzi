/** Dataset types and the derived indices the views work with. See `data/README.md`. */

import type {
	Character as Entry,
	Characters,
	CharactersMeta,
	Component,
	Ids,
	KindType,
	Role,
	Subcomponent
} from '../../data/characters';
import type { Signifika, Signifikum } from '../../data/signifika';

export type { Characters, Component, Ids, KindType, Role, Signifika, Signifikum, Subcomponent };

/** Where a component is to be seen: in the character as printed, or only in an older or other form. */
export type Form = Component['form'];

/** What a part does in a character, as one kind: a part with both roles is its own kind. */
export type PartKind = 'signifikum' | 'phonetikum' | 'beides' | 'komponente';

export function partKind({ roles }: Component): PartKind {
	const sig = roles.includes('signifikum');
	const phon = roles.includes('phonetikum');
	return sig && phon ? 'beides' : sig ? 'signifikum' : phon ? 'phonetikum' : 'komponente';
}

// The parts by where they are to be seen, then as the IDS cuts the glyph, from the outside in:
// 氵 before 青 in 清, 囗 before 玉 in 国. One the IDS does not place follows those it does, and
// ties keep Guder's order.
const FORMS: Form[] = ['heute', 'traditionell', 'historisch', 'japanisch'];
// a slot as the index of the part under each operator, `⿱0⿰1` as [0, 1]
const slotPath = (slot: string) => [...slot.matchAll(/\d+/g)].map(Number);
const slotBefore = (a: number[], b: number[]) => {
	for (let k = 0; k < Math.min(a.length, b.length); k++) if (a[k] !== b[k]) return a[k] - b[k];
	return a.length - b.length;
};

/**
 * The indices of the components a character is shown made of, in the order their pills and
 * strokes come. A part only the IDS shows, which Guder does not name (中's 口), is left out: no
 * pill, its strokes plain, and no edge in the graph either. One the review gives a role is not
 * (公's 八 and 厶).
 */
export function partOrder(c: Character): number[] {
	// a part in several places (品's 口, 街's 行 round 圭) counts where it comes first
	const firstSlot = (i: number) => c.ids?.slots[i]?.map(slotPath).sort(slotBefore)[0] ?? null;
	// A part the IDS does not place but a correction gives strokes counts as today's glyph has it,
	// by its first stroke: 后's 女, the three strokes at the top, before its 口.
	const firstStroke = (i: number) => (c.strokes?.[i]?.length ? Math.min(...c.strokes[i]!) : null);
	// One lit in the long glyph alone counts as the long form has it, whatever its form, and goes
	// by its first stroke there: 业's 凿, at the top of 業, before 木.
	const firstLong = (i: number) => (c.strokesLong?.[i]?.length ? Math.min(...c.strokesLong[i]!) : null);
	// A part Guder names as added later goes after all the others, wherever it stands: 处's 虍.
	const shownToday = (comp: Component, i: number) =>
		comp.late ? FORMS.length : firstStroke(i) !== null ? 0 : firstLong(i) !== null ? 1 : FORMS.indexOf(comp.form);
	return c.components
		.map((comp, i) => ({ comp, i, at: firstSlot(i), first: firstStroke(i), long: firstLong(i) }))
		.filter(({ comp }) => !comp.ids || comp.roles.some((r) => r !== 'komponente'))
		.toSorted(
			(a, b) =>
				shownToday(a.comp, a.i) - shownToday(b.comp, b.i) ||
				(a.first === null && b.first === null && a.long !== null && b.long !== null
					? a.long - b.long
					: a.at && b.at
						? slotBefore(a.at, b.at)
						: a.first !== null && b.first !== null
							? a.first - b.first
							: Number(!a.at) - Number(!b.at))
		)
		.map(({ i }) => i);
}

/** An entry of `characters.json`, or the graph's stand-in for a glyph that has none, which has no `ids`. */
export interface Character extends Omit<Entry, 'ids'> {
	ids?: Ids;
}

/** An HSK 3.0 level: 1 to 6, and 7 for the advanced band 7–9, which the syllabus does not split. */
export type HskLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** The 3088 recognition characters of the HSK 3.0 syllabus (2025), by level. See `data/README.md`. */
export interface HskList {
	meta: {
		source: string;
		fetched: string;
		license: string;
		notice: string;
	};
	levels: Record<string, HskLevel>;
}

/**
 * A Signifikum that is no listed character (艹, 宀), dressed up as one so the graph can draw it
 * beside the characters. Its rank is negative, the id in Guder's list.
 */
export interface Bound extends Character {
	signifikum: Signifikum;
}

export const isBound = (c: Character): c is Bound => 'signifikum' in c;

/**
 * A glyph Guder uses that is neither a listed character nor a Signifikum from his list (隹, 廾),
 * dressed up as one so the graph can draw it all the same. Its rank is its code point, negated.
 */
export interface Unlisted extends Character {
	unlisted: true;
}

export const isUnlisted = (c: Character): c is Unlisted => 'unlisted' in c;

/**
 * The long form of a listed character (還 for 还), as a node of its own beside it, so the graph can
 * show how the character and its parts were simplified side by side. Its rank is its code point,
 * negated. A long form that is a listed character itself (後 for 后) needs none.
 */
export interface Long extends Character {
	/** The listed characters it was simplified to — mostly one, a few share their long form (會). */
	short: Character[];
}

export const isLong = (c: Character): c is Long => 'short' in c;

/** A listed character this entry is built from, and what it does there. */
export interface Part {
	rank: number;
	kind: PartKind;
	/** Where the part is to be seen: in the character as printed, or only in an older or other form. */
	form: Form;
	/** Where it sits in the glyph, after BabelStone's IDS (see `Ids`): null where that is not known. */
	slot: string[] | null;
}

/** How two characters are related, as seen from one of them — the closest tie first. */
export interface Links {
	/** Components of this entry that are listed characters themselves, or Signifika from Guder's list. */
	parts: Part[];
	/** Entries built from this character or Signifikum. */
	partsIn: number[];
	/** Explicit `Nr.X` references in this entry's prose that resolve to a listed character. */
	refs: number[];
	/** Entries whose prose references this one via `Nr.X`. */
	refsIn: number[];
	/** Listed characters whose glyph merely appears in this entry's prose. */
	mentions: number[];
	/** Entries whose prose merely contains this glyph. */
	mentionsIn: number[];
	/** What this form became in the simplified script: 還 → 还. */
	simplified: number[];
	/** What this form was before the simplification. */
	simplifiedFrom: number[];
	/**
	 * What this form became only within one long form, `whole`, as that became its short form:
	 * 睘 → 不 as 還 became 还, 艹 → 广 as 莊 became 庄.
	 */
	simplifiedWithin: { rank: number; whole: number }[];
}

/** The eras of `historical.json`, oldest first. */
export type Era = 'shang' | 'zhou' | 'spring' | 'warring' | 'qin' | 'han';

/** The script of a historical form, after its category on Commons. */
export type Script = 'oracle' | 'bronze' | 'chu-slip' | 'chu-silk' | 'seal' | 'qin-slip' | 'clerical' | 'hanjian';

/** A book handed down that a historical form is copied from. */
export type Book = 'shuowen';

/** One drawing from Wikimedia Commons, in `static/historical/`. */
export interface HistoricalForm {
	/** The Commons file name, which may be another glyph than the one asked for: 的 → 旳-seal.svg. */
	file: string;
	script: Script;
	/** Where its category on Commons gives no period. */
	undated?: true;
	/** The book it is copied from, where it is handed down rather than excavated. */
	book?: Book;
	/** The long form's file that draws the same, from another tracing (体-seal.svg, 體-seal.svg). */
	same?: string;
	licence: string;
	/** Only where the licence asks for attribution. */
	artist?: string;
}

/** The historical forms of one glyph by era, each era's in the order to show them. */
export type HistoricalForms = Partial<Record<Era, HistoricalForm[]>>;

/** `data/historical.json`, written by `scripts/historical.py`. */
export interface HistoricalList {
	meta: { source: string; generated: string; eras: Era[] };
	forms: Record<string, HistoricalForms>;
}

export interface Guzi {
	meta: CharactersMeta;
	characters: Character[];
	byRank: Map<number, Character>;
	/** Simplified headwords, plus traditional forms where they don't collide with a headword. */
	byGlyph: Map<string, Character>;
	/** The Signifika that are no listed characters, by their negative rank. */
	bound: Map<number, Bound>;
	/** The other glyphs of the prose and the components that have no entry, by their negative rank. */
	unlisted: Map<number, Unlisted>;
	/** The long forms that are no listed characters, by their negative rank. */
	long: Map<number, Long>;
	/** Links of the characters and of the bound Signifika. */
	links: Map<number, Links>;
	/** Where Guder's list of the Signifika is to be found. */
	signifikaSource: string;
	/** The listed character or bound Signifikum a component is, if any. */
	partOf: (comp: Component) => Character | undefined;
	/** Whether two glyphs are forms of the same Signifikum: 讠 and 言, 月 and 肉. */
	sameSignifikum: (a: string, b: string) => boolean;
	/** HSK 3.0 level by rank, for the characters on the HSK list. */
	hsk: Map<number, HskLevel>;
	/** How many characters the whole HSK list has up to each level, on the list of the most frequent or not. */
	hskUpTo: Record<HskLevel, number>;
	/** Historical forms by glyph, kept apart for the headword and its traditional form: 后 and 後. */
	historical: Map<string, HistoricalForms>;
}

export const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{2fa1f}]/u;
export const CJK_ALL = new RegExp(CJK.source, 'gu');
/** A glyph with its reading right after it: 隹 /zhuī/, 隹 (/zhuī/). */
const READ_AFTER = new RegExp(`(${CJK.source})\\s*\\(?/([^/\\s]{1,12})/`, 'gu');

export function buildIndex(
	{ meta, characters }: Characters,
	list: Signifika,
	hskList: HskList,
	historicalList: HistoricalList
): Guzi {
	const { signifika } = list;
	const byRank = new Map(characters.map((c) => [c.rank, c]));
	const byGlyph = new Map(characters.map((c) => [c.char, c]));
	for (const c of characters) {
		if (c.traditional && !byGlyph.has(c.traditional)) byGlyph.set(c.traditional, c);
	}

	// Each Signifikum stands for the listed character that is one of its forms, where Guder names
	// one (亻 → 人, 讠 → 言). The others — 艹, 宀, 纟, 犭 … — get entries of their own.
	const bound = new Map<number, Bound>();
	const standsFor = new Map<Signifikum, Character>();
	for (const s of signifika) {
		const [named] = s.named;
		const listed = s.named.length === 1 && s.forms.some((f) => f.glyph === named) && byGlyph.get(named);
		if (listed) {
			standsFor.set(s, listed);
			continue;
		}
		const { glyph, name } = s.forms[0];
		const readings = [{ pinyin: name ?? '', gloss: s.meaning }];
		const entry = {
			rank: -s.id,
			char: glyph,
			traditional: null,
			readings,
			pinyin: name ? [name] : []
		};
		bound.set(-s.id, {
			...entry,
			components: [],
			refs: [],
			text: '',
			signifikum: s
		});
	}
	// 阝 is two Signifika, told apart only by the full form; alone it stays unresolved
	const signifikumOf = new Map<string, Signifikum | null>();
	for (const s of signifika) {
		for (const g of [...s.forms.map((f) => f.glyph), ...s.named, ...s.aliases]) {
			signifikumOf.set(g, signifikumOf.has(g) && signifikumOf.get(g) !== s ? null : s);
		}
	}
	const nodeOf = (glyph: string): Character | undefined => {
		const s = signifikumOf.get(glyph);
		return byGlyph.get(glyph) ?? (s ? (standsFor.get(s) ?? bound.get(-s.id)) : undefined);
	};
	// The glyphs a Signifikum is written with, to tell its forms (水 for 氵, 肉 for 月, 阜 for 阝).
	const glyphsOf = new Map(
		signifika.map((s) => [s, new Set([...s.forms.map((f) => f.glyph), ...s.named, ...s.aliases])])
	);
	const sameSignifikum = (a: string, b: string) => {
		const s = signifikumOf.get(a);
		return !!s && glyphsOf.get(s)!.has(b);
	};
	// The part as today's glyph has it. Its `full` counts first where that is a form of the same
	// Signifikum (肉 for 月, 玉 for 王), and where its glyph is no node of its own (玉 for ⺩, 竹 for
	// ⺮). Otherwise it is its glyph: 这's 文 is 文, though Guder names 言 beside it, which only 這 has,
	// else its long form.
	const partOf = (comp: Component): Character | undefined => {
		const own = comp.char ? nodeOf(comp.char) : undefined;
		const full = comp.full ? nodeOf(comp.full) : undefined;
		if (comp.full && comp.char && sameSignifikum(comp.full, comp.char)) return full ?? own;
		return own ?? full ?? (comp.long ? nodeOf(comp.long) : undefined);
	};

	const noLinks = (): Links => ({
		parts: [],
		partsIn: [],
		refs: [],
		refsIn: [],
		mentions: [],
		mentionsIn: [],
		simplified: [],
		simplifiedFrom: [],
		simplifiedWithin: []
	});
	const links = new Map<number, Links>([...characters, ...bound.values()].map((c) => [c.rank, noLinks()]));

	// The long form of each listed character that has one — the listed character itself where its
	// long form is on the list as well (後 for 后).
	const long = new Map<number, Long>();
	const longOf = new Map<Character, Character>();
	for (const c of characters) {
		if (!c.traditional) continue;
		const found = byGlyph.get(c.traditional);
		const listed = found?.char === c.traditional ? found : undefined;
		const rank = -c.traditional.codePointAt(0)!;
		if (!listed && !long.has(rank)) {
			const { readings, pinyin } = c;
			long.set(rank, {
				rank,
				char: c.traditional,
				traditional: null,
				readings,
				pinyin,
				components: [],
				refs: [],
				text: '',
				short: []
			});
			links.set(rank, noLinks());
		}
		const form = listed || long.get(rank)!;
		if (isLong(form)) form.short.push(c);
		longOf.set(c, form);
	}
	// Where two characters were merged into one short form, the other's long form is a node as
	// well, with the parts only it has: 髮 beside 發 for 发.
	const otherLongOf = (c: Character, glyph: string): Character => {
		const listed = byGlyph.get(glyph);
		if (listed?.char === glyph) return listed;
		const rank = -glyph.codePointAt(0)!;
		if (!long.has(rank)) {
			const { readings, pinyin } = c;
			long.set(rank, {
				rank,
				char: glyph,
				traditional: null,
				readings,
				pinyin,
				components: [],
				refs: [],
				text: '',
				short: []
			});
			links.set(rank, noLinks());
		}
		const form = long.get(rank)!;
		if (!form.short.includes(c)) form.short.push(c);
		return form;
	};

	// Whatever else Guder names gets a node of its own, with the reading that follows it in the
	// prose most often and the meaning the components give it most often.
	const unlisted = new Map<number, Unlisted>();
	const readings = new Map<string, Map<string, number>>();
	const meanings = new Map<string, Map<string, number>>();
	const count = (tally: Map<string, Map<string, number>>, glyph: string, value: string) => {
		if (!tally.has(glyph)) tally.set(glyph, new Map());
		tally.get(glyph)!.set(value, (tally.get(glyph)!.get(value) ?? 0) + 1);
	};
	const commonest = (tally?: Map<string, number>) =>
		tally && [...tally].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
	// a meaning no other ties with: 厶 is „Körper“ in 能, „Höhle“ in 去, „Mund“ in 勾, and so none
	const clearest = (tally?: Map<string, number>) => {
		const [first, second] = [...(tally ?? [])].sort((a, b) => b[1] - a[1]);
		return first && (!second || first[1] > second[1]) ? first[0] : undefined;
	};
	for (const c of characters) {
		for (const m of c.text.matchAll(READ_AFTER)) count(readings, m[1], m[2]);
		// the meaning goes with both shapes of the part: 佥 in 验 and 僉 in 驗
		for (const comp of c.components) {
			for (const glyph of new Set([comp.char, comp.full, comp.long])) {
				if (glyph && comp.meaning) count(meanings, glyph, comp.meaning);
			}
		}
	}
	const unlistedOf = (glyph: string): Unlisted => {
		const rank = -glyph.codePointAt(0)!;
		if (!unlisted.has(rank)) {
			const pinyin = commonest(readings.get(glyph));
			const gloss = clearest(meanings.get(glyph)) ?? null;
			unlisted.set(rank, {
				rank,
				char: glyph,
				traditional: null,
				readings: pinyin || gloss ? [{ pinyin: pinyin ?? '', gloss }] : [],
				pinyin: pinyin ? [pinyin] : [],
				components: [],
				refs: [],
				text: '',
				unlisted: true
			});
			links.set(rank, noLinks());
		}
		return unlisted.get(rank)!;
	};
	/**
	 * The part with the glyph the IDS found for one Guder names only by its meaning, 女 for 愧's
	 * „Frau“, or else the one the review gives it, 又 for 有's „Hand“.
	 */
	const named = (c: Character, i: number): Component => {
		const glyph = c.components[i].char ? null : (c.ids?.glyphs?.[i] ?? c.components[i].glyph);
		return glyph ? { ...c.components[i], char: glyph } : c.components[i];
	};
	/** The part as today's glyph has it, as a node of its own if need be: 佥 in 验. */
	const shortPartOf = (comp: Component): Character | undefined => {
		const same = comp.full && comp.char && sameSignifikum(comp.full, comp.char);
		const glyph = same ? comp.full : (comp.char ?? comp.full);
		return partOf(comp) ?? (glyph ? unlistedOf(glyph) : undefined);
	};
	/**
	 * The part as the long form has it, by the glyph the IDS finds it as there (`longGlyphs`): 睘 in
	 * 還, as a node of its own if need be.
	 */
	const longPartOf = (comp: Component, glyph: string): Character => {
		const listed = byGlyph.get(glyph);
		// 門 in 們 is the long form of 门
		if (listed) return listed.char === glyph ? listed : (longOf.get(listed) ?? listed);
		// a shape that is no node of its own stands for its full form, as in today's glyph: ⺩ in 瓊
		return nodeOf(glyph) ?? (glyph === comp.char && comp.full ? nodeOf(comp.full) : undefined) ?? unlistedOf(glyph);
	};
	const simplify = (from: Character, to: Character) => {
		const l = links.get(from.rank)!;
		if (from === to || l.simplified.includes(to.rank)) return;
		l.simplified.push(to.rank);
		links.get(to.rank)!.simplifiedFrom.push(from.rank);
	};
	for (const c of characters) {
		const own = links.get(c.rank)!;
		own.refs = c.refs.filter((r) => byRank.has(r));
		for (const r of own.refs) links.get(r)!.refsIn.push(c.rank);

		// A part only the long form has is that form's, where it has a node of its own and the IDS
		// finds the part in it: 鄉 is drawn into 響, not into 响. One the IDS does not find stays with
		// the character, as it does where the long form has no node (後 for 后 is on the list).
		const form = longOf.get(c);
		const { longSlots, longGlyphs, longIn } = c.ids ?? {};
		const ownLong = form && isLong(form) ? form : undefined;
		c.components.forEach((comp, i) => {
			// a part only the IDS shows is no relation Guder states (中's 口), but one the review gives
			// a role is one (公's 八 and 厶)
			if (comp.ids && comp.roles.every((r) => r === 'komponente')) return;
			if (comp.form === 'traditionell' && ownLong && longSlots?.[i]) return;
			// one of the other long form goes there: 髟 into 髮, not into 发
			if (comp.form === 'traditionell' && longIn?.[i]) {
				const other = otherLongOf(c, longIn[i]!);
				simplify(other, c);
				const target = shortPartOf(comp);
				const parts = links.get(other.rank)!.parts;
				if (target && target !== other && !parts.some((p) => p.rank === target.rank)) {
					parts.push({
						rank: target.rank,
						kind: partKind(comp),
						form: 'heute',
						slot: null
					});
					links.get(target.rank)!.partsIn.push(other.rank);
				}
				return;
			}
			const target = shortPartOf(named(c, i));
			// two parts may lead to the same character (氵 and 水); the first one counts
			if (!target || target === c || own.parts.some((p) => p.rank === target.rank)) return;
			own.parts.push({
				rank: target.rank,
				kind: partKind(comp),
				form: comp.form,
				slot: c.ids?.slots[i] ?? null
			});
			links.get(target.rank)!.partsIn.push(c.rank);
		});

		// The long form takes the parts the IDS finds in it, as it has them: 睘 in 還, where 还 has
		// 不, and 亻 and 門 in 們. 响's 口 and 向 are not in 響. A long form on the list has parts of
		// its own.
		if (form) simplify(form, c);
		if (ownLong) {
			const parts = links.get(ownLong.rank)!.parts;
			c.components.forEach((comp, i) => {
				const [slot, glyph] = [longSlots?.[i], longGlyphs?.[i]];
				if (!slot || !glyph || comp.ids) return;
				const target = longPartOf(comp, glyph);
				if (target === ownLong || target === c || parts.some((p) => p.rank === target.rank)) return;
				parts.push({
					rank: target.rank,
					kind: partKind(comp),
					form: 'heute',
					slot
				});
				// A part only the long form has is new among the part's neighbours. One of today's is
				// only where the long form has it otherwise: 人 needs not bring along 們 beside 们, 門 does.
				const short = comp.form === 'heute' ? shortPartOf(comp) : undefined;
				if (comp.form === 'traditionell') links.get(target.rank)!.partsIn.push(ownLong.rank);
				else if (short && short !== target) {
					links.get(target.rank)!.partsIn.push(ownLong.rank);
					// 門 → 门 holds everywhere, 睘 → 不 only in 還 → 还
					if (longOf.get(short) === target) simplify(target, short);
					else links.get(target.rank)!.simplifiedWithin.push({ rank: short.rank, whole: ownLong.rank });
				}
			});
		}

		// a component is more than a mention, and an `Nr.X` more than a glyph in passing — and the
		// long form and its parts, which are tied to the character anyway (這's 言 in the prose of 这)
		const seen = new Set<number>([c.rank, ...own.refs, ...own.parts.map((p) => p.rank)]);
		if (form) seen.add(form.rank);
		for (const p of ownLong ? links.get(ownLong.rank)!.parts : []) seen.add(p.rank);
		for (const glyph of c.text.match(CJK_ALL) ?? []) {
			// a long form with a node of its own is meant as itself: 廣 in 廣雅, not 广
			const target =
				long.get(-glyph.codePointAt(0)!) ??
				byGlyph.get(glyph) ??
				partOf({ char: glyph, roles: [], certain: true, form: 'heute' }) ??
				unlistedOf(glyph);
			if (!target || seen.has(target.rank)) continue;
			seen.add(target.rank);
			own.mentions.push(target.rank);
			links.get(target.rank)!.mentionsIn.push(c.rank);
		}
	}

	const hsk = new Map<number, HskLevel>();
	for (const c of characters) {
		const level = hskList.levels[c.char];
		if (level) hsk.set(c.rank, level);
	}
	const hskUpTo = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
	for (const level of Object.values(hskList.levels)) {
		for (let l = level; l <= 7; l++) hskUpTo[l as HskLevel]++;
	}

	return {
		meta,
		characters,
		byRank,
		byGlyph,
		bound,
		unlisted,
		long,
		links,
		signifikaSource: list.meta.source,
		partOf,
		sameSignifikum,
		hsk,
		hskUpTo,
		historical: new Map(Object.entries(historicalList.forms))
	};
}

/** Resolve a URL parameter — a rank ("503") or a glyph ("响", "響") — to a character. */
export function lookup(guzi: Guzi, id: string): Character | undefined {
	return /^\d+$/.test(id) ? guzi.byRank.get(Number(id)) : guzi.byGlyph.get(id);
}

/** Like `lookup`, but a negative rank finds a bound Signifikum, an unlisted glyph or a long form — for the graph, which holds them all. */
export function lookupNode(guzi: Guzi, id: string): Character | undefined {
	return /^-\d+$/.test(id) ? characterOf(guzi, Number(id)) : lookup(guzi, id);
}

/** The node a glyph stands for in the graph: a listed character, a Signifikum or a glyph Guder only names. */
export function nodeOfGlyph(guzi: Guzi, glyph: string): Character | undefined {
	return (
		guzi.byGlyph.get(glyph) ??
		guzi.partOf({ char: glyph, roles: [], certain: true, form: 'heute' }) ??
		guzi.unlisted.get(-glyph.codePointAt(0)!)
	);
}

/** The listed character, bound Signifikum, unlisted glyph or long form of this rank. */
export function characterOf(guzi: Guzi, rank: number): Character | undefined {
	return guzi.byRank.get(rank) ?? guzi.bound.get(rank) ?? guzi.unlisted.get(rank) ?? guzi.long.get(rank);
}

/**
 * A random character to explore next — on request one that takes part in the `Nr.X` network.
 * `except` keeps out those already at hand: the one being read, or a whole graph of them.
 */
export function randomCharacter(guzi: Guzi, except?: Character | Character[], connected = false): Character {
	const known = except === undefined ? [] : [except].flat();
	const pool = guzi.characters.filter((c) => {
		const l = guzi.links.get(c.rank)!;
		return !known.includes(c) && (!connected || l.refs.length + l.refsIn.length > 0);
	});
	return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * How a part of the entry reads: as the reading pass wrote it down, else as Guder writes it
 * after the part in the entry's prose (的's 勺 /sháo/, 望's 王 /tǐng/), else as its own entry
 * reads. The name of a Signifikum is no reading. A part shown as what it came from (`Ids.from`)
 * reads as that: 寺's 土 as the 止 /zhǐ/ it was, 听's 斤 as the 厅 /tīng/ it should be.
 * Where Guder gives the part more than one reading, it has them all: 甬 /yǒng//tǒng/ „yǒng/tǒng“.
 */
export function readingOf(guzi: Guzi, entry: Character, comp: Component, from?: string | null): string | null {
	const glyphs = [from, comp.char ?? comp.full].filter((g): g is string => !!g);
	if (comp.reading) return allReadings(entry.text, glyphs, comp.reading);
	for (const glyph of glyphs) {
		for (const m of entry.text.matchAll(READ_AFTER)) if (m[1] === glyph) return allReadings(entry.text, [glyph], m[2]);
	}
	const node = from ? nodeOfGlyph(guzi, from) : nodeOfPart(guzi, comp);
	return node && !isBound(node) ? (node.pinyin[0] ?? null) : null;
}

/** A glyph with two or more readings right after it: 幺 /āo//yāo/, 相 /xiāng//xiàng/. */
const READS_AFTER = new RegExp(`(${CJK.source})\\s*\\(?((?:/[^/\\s]{1,12}/){2,})`, 'gu');

/** `reading`, widened to all the readings Guder gives after one of `glyphs` where it is one of them. */
function allReadings(text: string, glyphs: string[], reading: string): string {
	const own = reading.split('/');
	for (const m of text.matchAll(READS_AFTER)) {
		if (!glyphs.includes(m[1])) continue;
		const all = m[2].split('/').filter(Boolean);
		if (own.every((r) => all.includes(r))) return all.join('/');
	}
	return reading;
}

/**
 * The components of `whole` that are `part`, by their index: 清's 氵 for 水. One Guder names only by
 * its meaning goes by the glyph the IDS finds for it, or else the one the review gives it.
 */
export function partsAs(guzi: Guzi, whole: Character, part: Character): number[] {
	return whole.components.flatMap((comp, i) => {
		const glyph = comp.char ? null : (whole.ids?.glyphs?.[i] ?? comp.glyph);
		return guzi.partOf(glyph ? { ...comp, char: glyph } : comp) === part ? [i] : [];
	});
}

/** What a part means: as Guder glosses it in the entry, else as its own entry does (否's 不 „nein, nicht“). */
export function meaningOf(guzi: Guzi, comp: Component): string | null {
	if (comp.meaning) return comp.meaning;
	const node = nodeOfPart(guzi, comp);
	return node ? shortGloss(node) : null;
}

/** The node of a part, a glyph Guder only names included: 勺 in 的. */
function nodeOfPart(guzi: Guzi, comp: Component): Character | undefined {
	const glyph = comp.char ?? comp.full;
	return guzi.partOf(comp) ?? (glyph ? guzi.unlisted.get(-glyph.codePointAt(0)!) : undefined);
}

/**
 * Short meaning for tiles and tooltips: the first reading that has a gloss, up to the sense its
 * next words qualify (就's „sich nähern“, not „; heute gramm. Partikel: entsprechend, …“).
 */
export function shortGloss(c: Character): string | null {
	return c.readings.find((r) => r.gloss)?.gloss?.split('; ')[0] ?? null;
}

/**
 * The grid's `?hsk=` filter: the highest HSK level it shows, 1 to 6 or 7 for the band 7–9,
 * or null for every character, those not on the list included.
 */
export function hskFilter(url: URL): HskLevel | null {
	const level = Number(url.searchParams.get('hsk'));
	return Number.isInteger(level) && level >= 1 && level <= 7 ? (level as HskLevel) : null;
}

/** Whether a character is on the HSK list up to `max` — every character passes without a filter. */
export function withinHsk(guzi: Guzi, c: Character, max: HskLevel | null): boolean {
	return max === null || (guzi.hsk.get(c.rank) ?? Infinity) <= max;
}
