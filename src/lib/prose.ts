/** Split Guder's prose into renderable segments: links, glyphs, pinyin and plain text. */
import { CJK, type Character, type Guzi } from './data';

export type Segment =
	| { kind: 'text'; text: string }
	| { kind: 'pinyin'; text: string }
	/** A CJK glyph; `target` is set when it is a listed character other than the entry itself. */
	| { kind: 'glyph'; text: string; target: Character | null }
	/** An `Nr.X` cross-reference; `target` is null when X is a gap or beyond the list. */
	| { kind: 'ref'; text: string; rank: number; target: Character | null };

const TOKEN = new RegExp(
	[
		String.raw`(?<ref>Nr[.,]\s?(?<rank>\d+))`,
		// pinyin between slashes; the lookbehind keeps "dies/e/r/s" and "der/die/das" out
		String.raw`(?<pinyin>(?<![a-zA-Z\u00c0-\u024f])/[a-zA-Z\u00c0-\u024f\u0300-\u036f\u04d7\u1e00-\u1eff\u00b7\u2019'-]{1,24}/)`,
		String.raw`(?<glyph>${CJK.source})`
	].join('|'),
	'gu'
);

export function segment(guzi: Guzi, entry: Character): Segment[] {
	const out: Segment[] = [];
	const { text } = entry;
	let last = 0;
	const pushText = (end: number) => {
		if (end > last) out.push({ kind: 'text', text: text.slice(last, end) });
	};

	for (const m of text.matchAll(TOKEN)) {
		const g = m.groups!;
		pushText(m.index);
		if (g.ref) {
			const rank = Number(g.rank);
			out.push({ kind: 'ref', text: g.ref, rank, target: guzi.byRank.get(rank) ?? null });
		} else if (g.pinyin) {
			out.push({ kind: 'pinyin', text: g.pinyin });
		} else {
			const target = guzi.byGlyph.get(g.glyph) ?? null;
			out.push({
				kind: 'glyph',
				text: g.glyph,
				target: target && target.rank !== entry.rank ? target : null
			});
		}
		last = m.index + m[0].length;
	}
	pushText(text.length);
	return out;
}
