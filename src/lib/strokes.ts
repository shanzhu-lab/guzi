import strokesUrl from '../../data/strokes.json?url';

/** The outlines of a glyph's strokes, after Make Me a Hanzi, in its square of 1024 (y up, 900 at the top). */
export interface Outlines {
	char: string;
	strokes: string[];
}

/**
 * A character's outlines, null where Make Me a Hanzi lacks it, and those of its traditional glyph
 * beside them, and of its other forms a part stands in, by glyph (`strokesIn`: 髮 for 发).
 */
export interface Strokes {
	char: string;
	strokes: string[] | null;
	long?: Outlines;
	in?: Record<string, string[]>;
}

/** `data/strokes.json`, cut from chars-makemeahanzi by `scripts/data.ts`: Arphic's outlines, changed as `notice` says. */
interface StrokesList {
	notice: string;
	strokes: Record<string, Strokes>;
}

// One hashed asset, as the dataset is, so the service worker keeps it for offline use. Fetched
// once, the first time a glyph is drawn.
let loaded: Promise<StrokesList | null> | null = null;

/** The strokes of the character at `rank`; null where there are none. */
export async function strokesOf(rank: number): Promise<Strokes | null> {
	loaded ??= fetch(strokesUrl)
		.then((r) => (r.ok ? (r.json() as Promise<StrokesList>) : null))
		.catch(() => null);
	return (await loaded)?.strokes[rank] ?? null;
}
