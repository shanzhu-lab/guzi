/**
 * Typesets a set of characters as one sheet and paints it on a canvas, from which the export
 * view makes a PNG. Everything is laid out in design units (CSS px at scale 1); `scale` only
 * multiplies the pixels, so the same sheet can be saved small or large.
 *
 * The sheet is one column, set like a page from a glossary: every character stands large and
 * flush left in a gutter of its own, and everything said about it hangs in the text column
 * beside it, so the glyphs line up down the page and the prose keeps one measure. Nothing is
 * boxed; a hairline is all that separates one entry from the next.
 *
 * Painting happens in two passes: a measuring pass on a scratch context builds the blocks and
 * their heights (the sheet is as tall as its content), then the canvas is sized and the
 * collected draw operations run.
 *
 * The post, made for Instagram, is read on a phone the width of the screen, so it holds at
 * most four characters, set as entries just as on the sheet, with Guder's prose in full and as
 * large as it fits. The glyphs' gutter is drawn in tight, to leave the prose its width. It is
 * Instagram's portrait feed post, 4:5, and always saved at 1×, the 1080 px Instagram keeps,
 * whatever the scale says.
 *
 * On both, Guzi's address stands in the top right corner, across from the signet.
 */
import { type Character, type Guzi } from './data';
import { segment } from './prose';

export type Scheme = 'day' | 'night' | 'print';
export type Format = 'sheet' | 'post';

export interface ExportOptions {
	title: string;
	subtitle: string;
	/** Whether the head shows them at all — the words are kept either way. */
	showTitle: boolean;
	showSubtitle: boolean;
	scheme: Scheme;
	format: Format;
	/** Pixels per design unit. */
	scale: number;
	logo: boolean;
	ranks: boolean;
	credit: boolean;
}

export interface Sheet {
	/** Sheet size in design units. */
	width: number;
	height: number;
	/** Actual pixel size of the canvas … */
	pixels: { width: number; height: number };
	/** … and the scale it took, which may be less than asked for on very large sheets. */
	scale: number;
}

interface Palette {
	bg: string;
	ink: string;
	muted: string;
	line: string;
	accent: string;
	accentSoft: string;
	/** Nothing is filled in: no tinted plates, no colour — a sheet made to be printed. */
	plain?: boolean;
}

/** The app's own two themes, and one that spares the printer. */
const PALETTE: Record<Scheme, Palette> = {
	day: {
		bg: '#faf6ef',
		ink: '#1f1a17',
		muted: '#6b625a',
		line: '#e4dccf',
		accent: '#b3261e',
		accentSoft: '#f6e3df'
	},
	night: {
		bg: '#0d1016',
		ink: '#e3e6ec',
		muted: '#8f97a5',
		line: '#2e3542',
		accent: '#ee7b6b',
		accentSoft: '#3a2e34'
	},
	print: {
		bg: '#ffffff',
		ink: '#141210',
		muted: '#5b544d',
		line: '#bdb8b0',
		accent: '#141210',
		accentSoft: '#ffffff',
		plain: true
	}
};

export const SCHEMES: { id: Scheme; label: string }[] = [
	{ id: 'day', label: 'Tag' },
	{ id: 'night', label: 'Nacht' },
	{ id: 'print', label: 'Druck' }
];

export const FORMATS: { id: Format; label: string }[] = [
	{ id: 'sheet', label: 'Blatt' },
	{ id: 'post', label: 'Instagram' }
];

// The same three stacks as the app (see app.css) — canvas takes no CSS variables.
const UI = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Source Serif 4", Georgia';
const HANZI =
	'"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", "Noto Serif SC", STSong, SimSun, Jigmo2, Jigmo3, HanaMinB, "SimSun-ExtB", "MingLiU-ExtB", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", serif';

const ui = (size: number, weight: number | string = 400) => `${weight} ${size}px ${UI}`;
const prose = (size: number, style = '') => `${style} ${size}px ${SERIF}, serif`.trim();
/** For the title, which is a glyph as often as it is a word: the serifs, then the Han faces. */
const display = (size: number) => `${size}px ${SERIF}, ${HANZI}`;
const han = (size: number, weight: number | string = 400) => `${weight} ${size}px ${HANZI}`;
const sizeOf = (font: string) => Number(/(\d+(?:\.\d+)?)px/.exec(font)![1]);

/**
 * How one entry is set, in design units: the prose and the runs within it, the glyph and the
 * number under it, the gutter the glyph stands in and the text column beside it.
 */
interface Type {
	prose: number;
	leading: number;
	ref: number;
	han: number;
	glyph: number;
	nr: number;
	gutter: number;
	gap: number;
	text: number;
	/** Air above and below the hairline between two entries. */
	between: number;
}

/** The sheet's type. */
const SHEET: Type = {
	prose: 24,
	leading: 38,
	ref: 17,
	han: 26,
	glyph: 118,
	nr: 16,
	gutter: 148,
	gap: 44,
	text: 624,
	between: 34
};

/** Sheet geometry, all in design units. */
const PAD = 72;
const WIDTH = 2 * PAD + SHEET.gutter + SHEET.gap + SHEET.text;
const INNER = WIDTH - 2 * PAD;

/** The post: Instagram's 1080 × 1350 px, its margin, and how many characters it holds. */
const POST_W = 1080;
const POST_H = 1350;
const POST_PAD = 40;
const POST_INNER = POST_W - 2 * POST_PAD;
export const POST_MAX = 4;
/** The bounds the post's prose is sought between, and its glyphs' against the prose. */
const POST_PROSE = [8, 96];
const POST_GLYPH = [2.4, 5.9];

/**
 * The post's type at prose `size`: the sheet's grown to it, glyphs `glyph` large, and the
 * gutter drawn in tight around them, as the post has no width to spare.
 */
function postType(size: number, glyph: number): Type {
	const k = size / SHEET.prose;
	const g = Math.round(glyph);
	const [gutter, gap] = [Math.round(g * 1.04), Math.round(size * 1.1)];
	// on a phone the sheet's number is too small to read, so it grows by two fifths, though never
	// wider than the gutter: `Nr. 1234` is about four of its sizes wide
	const nr = Math.min(Math.round(SHEET.nr * k * 1.4), Math.floor(gutter / 4));
	return {
		prose: size,
		leading: Math.round(SHEET.leading * k),
		ref: Math.round(SHEET.ref * k),
		han: Math.round(SHEET.han * k),
		glyph: g,
		nr,
		gutter,
		gap,
		text: POST_INNER - gutter - gap,
		between: Math.round(SHEET.between * k)
	};
}
/** A canvas much larger than this is refused by mobile browsers. */
const MAX_PX = 8192;

type Ctx = CanvasRenderingContext2D;
type Op = (ctx: Ctx) => void;

/** One measured run of text in one style; `pill` fills a rounded plate behind it. */
interface Piece {
	text: string;
	font: string;
	color: string;
	/** Collapsible whitespace: dropped at a line's start and end. */
	space?: boolean;
	pill?: string;
	w: number;
}
type Run = Omit<Piece, 'w'>;
interface Line {
	pieces: Piece[];
	width: number;
}

const PILL_PAD = 7;

function scratch(): Ctx {
	const c = document.createElement('canvas');
	const ctx = c.getContext('2d');
	if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
	return ctx;
}

// A post tries its entries at one size after another, so the words are measured once.
const widths = new WeakMap<Ctx, Map<string, number>>();

function measure(m: Ctx, run: Run): Piece {
	let known = widths.get(m);
	if (!known) widths.set(m, (known = new Map()));
	const key = `${run.font}\n${run.text}`;
	let w = known.get(key);
	if (w === undefined) {
		m.font = run.font;
		w = m.measureText(run.text).width;
		known.set(key, w);
	}
	return { ...run, w: w + (run.pill ? 2 * PILL_PAD : 0) };
}

/** Words and the gaps between them, as separate runs, so a line can break anywhere it may. */
function words(text: string, font: string, color: string): Run[] {
	return text
		.split(/(\s+)/)
		.filter(Boolean)
		.map((t) => (/^\s+$/.test(t) ? { text: ' ', font, color, space: true } : { text: t, font, color }));
}

/** Greedy line breaking. */
function fit(m: Ctx, runs: Run[], width: number): Line[] {
	const lines: Line[] = [];
	let pieces: Piece[] = [];
	let w = 0;

	const flush = () => {
		while (pieces.length && pieces[pieces.length - 1].space) w -= pieces.pop()!.w;
		if (pieces.length) lines.push({ pieces, width: w });
		pieces = [];
		w = 0;
	};

	for (const run of runs) {
		if (!pieces.length && run.space) continue;
		const p = measure(m, run);
		if (pieces.length && w + p.w > width) {
			flush();
			if (p.space) continue;
		}
		pieces.push(p);
		w += p.w;
	}
	flush();
	return lines;
}

/**
 * Draws a block of lines whose text sits on a baseline derived from `size` — the block's leading
 * type size — so that mixed runs share one baseline.
 */
function paintLines(ctx: Ctx, lines: Line[], x: number, top: number, lh: number, size: number) {
	lines.forEach((line, i) => {
		const base = top + i * lh + (lh + size * 0.72) / 2;
		let cx = x;
		for (const p of line.pieces) {
			if (p.pill) {
				const fs = sizeOf(p.font);
				const h = fs * 1.6;
				plate(ctx, cx, base - fs * 0.33 - h / 2, p.w, h, h / 2, p.pill);
			}
			ctx.font = p.font;
			ctx.fillStyle = p.color;
			ctx.fillText(p.text, cx + (p.pill ? PILL_PAD : 0), base);
			cx += p.w;
		}
	});
}

/** A rounded rectangle, filled and optionally stroked (`roundRect` is not everywhere yet). */
function plate(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
	const radius = Math.min(r, w / 2, h / 2);
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.arcTo(x + w, y, x + w, y + h, radius);
	ctx.arcTo(x + w, y + h, x, y + h, radius);
	ctx.arcTo(x, y + h, x, y, radius);
	ctx.arcTo(x, y, x + w, y, radius);
	ctx.closePath();
	ctx.fillStyle = fill;
	ctx.fill();
	if (stroke) {
		ctx.lineWidth = 1.5;
		ctx.strokeStyle = stroke;
		ctx.stroke();
	}
}

/**
 * The baseline that puts a run's ink — not its em box — in the middle of a plate `h` tall.
 * Han glyphs hang low in the em box, so centring the box leaves them sitting too deep.
 */
function inkBaseline(m: Ctx, run: Run, top: number, h: number) {
	m.font = run.font;
	const t = m.measureText(run.text);
	return top + h / 2 + (t.actualBoundingBoxAscent - t.actualBoundingBoxDescent) / 2;
}

function hairline(ctx: Ctx, x: number, y: number, w: number, color: string) {
	ctx.fillStyle = color;
	ctx.fillRect(x, y, w, 1.5);
}

interface Block {
	height: number;
	ops: Op[];
}

/** One character: the glyph alone in the gutter, everything said about it in the text column. */
function card(m: Ctx, guzi: Guzi, c: Character, o: ExportOptions, P: Palette, t: Type): Block {
	const ops: Op[] = [];
	const at = (text: string, font: string, color: string, x: number, top: number, lh: number) => {
		const p = measure(m, { text, font, color });
		ops.push((ctx) => paintLines(ctx, [{ pieces: [p], width: p.w }], x, top, lh, sizeOf(font)));
		return lh;
	};

	// --- the gutter: the character large, with its number centred under it
	m.font = han(t.glyph);
	const glyphW = Math.max(m.measureText(c.char).width, t.glyph);
	// the glyph carries its own leading, and a little of it is given back so that its top edge
	// comes to rest on the same line as the first line of text beside it
	let ly = -t.glyph / 30;
	ly += at(c.char, han(t.glyph), P.ink, 0, ly, t.glyph * 1.06);
	if (o.ranks) {
		// the glyph's line box ends right below its ink, so the number needs air of its own
		const nr = measure(m, { text: `Nr. ${c.rank}`, font: ui(t.nr), color: P.muted });
		ly += t.nr;
		ly += at(nr.text, nr.font, nr.color, (glyphW - nr.w) / 2, ly, t.nr * 1.5);
	}

	const lines = proseLines(m, guzi, c, P, t);
	ops.push((ctx) => paintLines(ctx, lines, t.gutter + t.gap, 0, t.leading, t.prose));

	return { height: Math.max(ly, lines.length * t.leading), ops };
}

/** The text column: Guder's prose in full, with the pinyin, the glyphs and the refs it names. */
function proseLines(m: Ctx, guzi: Guzi, c: Character, P: Palette, t: Type): Line[] {
	const runs: Run[] = [];
	for (const s of segment(guzi, c)) {
		if (s.kind === 'text') runs.push(...words(s.text, prose(t.prose), P.ink));
		else if (s.kind === 'pinyin') runs.push({ text: s.text, font: prose(t.prose, 'italic'), color: P.accent });
		else if (s.kind === 'ref')
			runs.push({
				text: s.text.replace(/\s+/g, ' '),
				font: ui(t.ref),
				color: s.target ? P.accent : P.muted,
				pill: s.target && !P.plain ? P.accentSoft : undefined
			});
		else runs.push({ text: s.text, font: han(t.han), color: P.ink });
	}
	return fit(m, runs, t.text);
}

/** Entries one under the other, a hairline between them, from the top left of a column. */
function entries(m: Ctx, guzi: Guzi, cards: Character[], o: ExportOptions, P: Palette, t: Type, inner: number): Block {
	const ops: Op[] = [];
	let y = 0;
	cards.forEach((c, i) => {
		const block = card(m, guzi, c, o, P, t);
		const top = y;
		ops.push((ctx) => {
			ctx.save();
			ctx.translate(0, top);
			for (const op of block.ops) op(ctx);
			ctx.restore();
		});
		y += block.height;
		if (i < cards.length - 1) {
			const rule = y + t.between;
			ops.push((ctx) => hairline(ctx, 0, rule, inner, P.line));
			y = rule + 1.5 + t.between;
		}
	});
	return { height: y, ops };
}

/** Where Guzi lives, written out: the picture travels without its page. */
const HOME = 'shanzhu.de/guzi';

/** Guzi's address in the top right corner, on the signet's line of height `h`, in the middle of it. */
function home(m: Ctx, P: Palette, size: number, right: number, top: number, h: number): Op {
	const p = measure(m, { text: HOME, font: ui(size), color: P.muted });
	return (ctx) => paintLines(ctx, [{ pieces: [p], width: p.w }], right - p.w, top, h, size);
}

/**
 * The sheet's own head: the signet, Guzi's address across from it, the title, the subtitle — as
 * much of it as is wanted.
 */
function header(m: Ctx, o: ExportOptions, P: Palette): Block {
	const ops: Op[] = [];
	const title = o.showTitle ? o.title.trim() : '';
	const subtitle = o.showSubtitle ? o.subtitle.trim() : '';
	if (!o.logo && !o.credit && !title && !subtitle) return { height: 0, ops };

	let y = PAD;
	const row = o.logo || o.credit;
	if (o.credit) ops.push(home(m, P, 19, WIDTH - PAD, y, 42));

	if (o.logo) {
		const seal = measure(m, { text: '顾字', font: han(26, 700), color: P.plain ? P.ink : P.bg });
		const mark = measure(m, { text: 'Guzi', font: prose(28, '600'), color: P.ink });
		const sealW = seal.w + 22;
		const top = y;
		const sealBase = inkBaseline(m, seal, top, 42);
		ops.push((ctx) => {
			if (P.plain) plate(ctx, PAD, top, sealW, 42, 8, P.bg, P.line);
			else plate(ctx, PAD, top, sealW, 42, 8, P.accent);
			ctx.font = seal.font;
			ctx.fillStyle = seal.color;
			ctx.fillText(seal.text, PAD + 11, sealBase);
			ctx.font = mark.font;
			ctx.fillStyle = mark.color;
			ctx.fillText(mark.text, PAD + sealW + 14, top + 31);
		});
	}
	if (row) y += 42;

	if (title) {
		const lines = fit(m, words(title, display(56), P.ink), INNER);
		const top = (y += row ? 12 : 0);
		ops.push((ctx) => paintLines(ctx, lines, PAD, top, 68, 56));
		y += lines.length * 68;
	}

	if (subtitle) {
		const lines = fit(m, words(subtitle, ui(21), P.muted), INNER);
		const top = (y += title ? 2 : row ? 10 : 0);
		ops.push((ctx) => paintLines(ctx, lines, PAD, top, 31, 21));
		y += lines.length * 31;
	}

	const rule = (y += 30);
	ops.push((ctx) => hairline(ctx, PAD, rule, INNER, P.line));
	// the rule, and the air between it and the first entry
	return { height: y + 1.5 + 42 - PAD, ops };
}

/** The author with his title, under his German name, as the sheet is German throughout. */
export function authorName(guzi: Guzi): string {
	return `Prof. Dr. ${guzi.meta.author.replace(/\s*\p{Script=Han}.*$/u, '')}`;
}

/** Sizes the canvas for a sheet `width` × `height` and readies it for painting. */
function canvasFor(canvas: HTMLCanvasElement, width: number, height: number, o: ExportOptions, P: Palette) {
	// Very large sheets would exceed what the browser will allocate — such a sheet is saved
	// smaller rather than not at all.
	const scale = Math.min(o.scale, MAX_PX / width, MAX_PX / height);
	const pixels = { width: Math.round(width * scale), height: Math.round(height * scale) };

	canvas.width = pixels.width;
	canvas.height = pixels.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
	ctx.scale(scale, scale);
	ctx.textBaseline = 'alphabetic';
	ctx.fillStyle = P.bg;
	ctx.fillRect(0, 0, width, height);
	return { ctx, sheet: { width, height, pixels, scale } };
}

const run = (ctx: Ctx, ops: Op[], x: number, y: number) => {
	ctx.save();
	ctx.translate(x, y);
	for (const op of ops) op(ctx);
	ctx.restore();
};

/** Paints the sheet, or the post, on `canvas` and reports the size it came out at. */
export function paint(canvas: HTMLCanvasElement, guzi: Guzi, cards: Character[], o: ExportOptions): Sheet {
	if (o.format === 'post') return post(canvas, guzi, cards, o);
	const P = PALETTE[o.scheme];
	const m = scratch();

	const head = header(m, o, P);
	const body = entries(m, guzi, cards, o, P, SHEET, INNER);
	const top = PAD + head.height;

	const height = Math.round(top + body.height + PAD);

	const { ctx, sheet } = canvasFor(canvas, WIDTH, height, o, P);
	run(ctx, head.ops, 0, 0);
	run(ctx, body.ops, PAD, top);
	return sheet;
}

// --- the post

/**
 * The post's head, in place: the signet top left, Guzi's address top right, the title and the
 * subtitle under them, and a rule. Reports where the room below it begins.
 */
function postHead(m: Ctx, o: ExportOptions, P: Palette): { ops: Op[]; bottom: number } {
	const ops: Op[] = [];
	const title = o.showTitle ? o.title.trim() : '';
	const subtitle = o.showSubtitle ? o.subtitle.trim() : '';
	let y = POST_PAD;
	let row = 0;

	if (o.logo) {
		const seal = measure(m, { text: '顾字', font: han(34, 700), color: P.plain ? P.ink : P.bg });
		const mark = measure(m, { text: 'Guzi', font: prose(36, '600'), color: P.ink });
		const sealW = seal.w + 28;
		const sealBase = inkBaseline(m, seal, y, 56);
		ops.push((ctx) => {
			if (P.plain) plate(ctx, POST_PAD, POST_PAD, sealW, 56, 10, P.bg, P.line);
			else plate(ctx, POST_PAD, POST_PAD, sealW, 56, 10, P.accent);
			ctx.font = seal.font;
			ctx.fillStyle = seal.color;
			ctx.fillText(seal.text, POST_PAD + 14, sealBase);
			ctx.font = mark.font;
			ctx.fillStyle = mark.color;
			ctx.fillText(mark.text, POST_PAD + sealW + 18, POST_PAD + 41);
		});
		row = 56;
	}

	if (o.credit) {
		ops.push(home(m, P, 24, POST_W - POST_PAD, POST_PAD, 56));
		row = 56;
	}
	y += row;

	if (title) {
		const lines = fit(m, words(title, display(60), P.ink), POST_INNER);
		const top = (y += row ? 10 : 0);
		ops.push((ctx) => paintLines(ctx, lines, POST_PAD, top, 70, 60));
		y += lines.length * 70;
	}

	if (subtitle) {
		const lines = fit(m, words(subtitle, ui(28), P.muted), POST_INNER);
		const top = (y += title ? 2 : row ? 10 : 0);
		ops.push((ctx) => paintLines(ctx, lines, POST_PAD, top, 38, 28));
		y += lines.length * 38;
	}

	if (y === POST_PAD) return { ops, bottom: POST_PAD };
	const rule = y + 28;
	ops.push((ctx) => hairline(ctx, POST_PAD, rule, POST_INNER, P.line));
	return { ops, bottom: rule + 1.5 + 36 };
}

/** The post for Instagram: the head, and up to four entries in the room under it. */
function post(canvas: HTMLCanvasElement, guzi: Guzi, cards: Character[], o: ExportOptions): Sheet {
	if (cards.length > POST_MAX) throw new Error(`Ein Instagram-Bild fasst bis zu ${POST_MAX} Zeichen.`);
	const P = PALETTE[o.scheme];
	const m = scratch();
	const head = postHead(m, o, P);
	const room = POST_H - POST_PAD - head.bottom;

	// The glyphs are as tall as the prose beside them is on average, number and all, so that
	// neither column leaves the other standing in empty space. How tall that is, the prose
	// tells when set beside the widest gutter it may get.
	const [least, most] = POST_GLYPH;
	const typeAt = (size: number) => {
		const wide = postType(size, size * most);
		const tall = cards.map((c) => proseLines(m, guzi, c, P, wide).length * wide.leading);
		const mean = tall.reduce((a, b) => a + b, 0) / tall.length - (o.ranks ? 2.5 * wide.nr : 0);
		return postType(size, Math.min(Math.max(mean / 1.03, size * least), size * most));
	};
	const set = (size: number) => entries(m, guzi, cards, o, P, typeAt(size), POST_INNER);

	// the largest prose that fits, sought by halving: the whole of it is shown, however small
	let [lo, hi] = POST_PROSE;
	let body = set(lo);
	while (hi - lo > 0.25) {
		const mid = Math.round((lo + hi) * 2) / 4;
		const b = set(mid);
		if (b.height <= room) [lo, body] = [mid, b];
		else hi = mid;
	}

	const { ctx, sheet } = canvasFor(canvas, POST_W, POST_H, { ...o, scale: 1 }, P);
	for (const op of head.ops) op(ctx);
	// what room is left goes above and below the entries alike
	run(ctx, body.ops, POST_PAD, head.bottom + Math.max(0, (room - body.height) / 2));
	return sheet;
}

/** `guzi-食-良.png` — a name that says what the image holds. */
export function filename(title: string, cards: Character[]): string {
	const slug = title
		.trim()
		.replace(/\s+/g, '-')
		.replace(/[^\p{L}\p{N}-]+/gu, '')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 60);
	return `guzi-${
		slug ||
		cards
			.map((c) => c.rank)
			.join('-')
			.slice(0, 40) ||
		'karten'
	}.png`;
}
