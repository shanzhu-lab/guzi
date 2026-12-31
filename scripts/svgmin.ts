// Minify the historical forms in `static/historical/` in place, with SVGO.
//
// The drawings come from Commons as their editors saved them: Inkscape's metadata,
// namespaces and coordinates to six or more decimals. SVGO's default preset strips
// what does not render and rounds every number to two decimals, which halves the
// files and more. Rendered and compared pixel by pixel against the originals at
// 448 and 896 px, the lightbox at 1x and 2x, no file changes in more than 0.1% of
// its pixels, and no change is visible by eye. One decimal moves whole strokes by
// a pixel or two in some files, so two it is.
//
// The viewBox stays (the preset would drop it where width and height say the
// same): the strip sizes the <img> by CSS. So do width and height, which give the
// lightbox its size.
//
// It also brings the colours down to two: black, and the grey of the faded strokes
// in view Z's glyph (light theme) for what the editors drew in grey, the strokes that are damaged or
// uncertain on the object. They used #bababa mostly, but #b3b3b3, #999 and #e6e6e6
// as well, and near-blacks from #010101 to #494949, which left whole characters a
// washed-out grey. A colour lighter than GREY_FROM becomes the grey, a darker one
// black, white becomes none (a background square, stray specks). Tracings that
// stack faint layers under the strokes lose the layers under half opacity and the
// opacity of the rest.
//
// Only files in the public domain or under CC0 are touched. The others' licences
// (CC BY-SA, OGDL-Taiwan) ask that changes be marked, so they stay as Commons
// has them. None of them has a colour but black.
//
// Run it after `scripts/historical.py` has fetched new files. Rerunning it changes
// nothing:
//
//     node scripts/svgmin.ts
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimize, type Config } from 'svgo';

type Plugin = NonNullable<Config['plugins']>[number];
type Index = { forms: Record<string, Record<string, { file: string; licence: string }[]>> };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'static/historical');
const INDEX = join(ROOT, 'data/historical.json');
const FREE = new Set(['Public domain', 'CC0']);

// `.part.faded` in view Z, `--muted` 45% into `--surface`, worked out for the light theme of
// src/app.css. The dark theme inverts the forms and turns the hue back, which makes it #4c4741,
// near that theme's faded strokes, #59534c.
const GREY = '#bcb7b1';
const GREY_FROM = 0x90; // lighter than #8f8f8f is grey
const PAPER_FROM = 0xf8; // and lighter than #f7f7f7 is no colour at all
const COLOURS = new Set(['fill', 'stroke', 'stop-color', 'color']);
const OPACITIES = new Set(['opacity', 'fill-opacity', 'stroke-opacity']);

/** The colour `value` comes down to, or `value` itself where it is no colour of its own. */
function twoTone(value: string): string {
	const v = value.trim().toLowerCase();
	if (v === GREY) return GREY;
	const named = ({ black: '#000', white: '#fff' } as Record<string, string>)[v];
	const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(named ?? v)?.[1];
	if (!hex) return value; // none, currentColor, url(#…)
	const rgb = (hex.length <= 4 ? [...hex.slice(0, 3)].map((c) => c + c) : hex.slice(0, 6).match(/../g)!).map((c) =>
		parseInt(c, 16)
	);
	const grey = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
	return grey >= PAPER_FROM ? 'none' : grey >= GREY_FROM ? GREY : '#000';
}

/** Black and one grey, and no faint layers: an SVGO plugin, run after the preset. */
const twoTones: Plugin = {
	name: 'twoTones',
	fn: () => ({
		element: {
			enter(node, parent) {
				if (node.name === 'style') {
					for (const child of node.children)
						if (child.type === 'text' || child.type === 'cdata')
							child.value = child.value.replace(
								/(^|[{;\s])(fill|stroke|stop-color|color)(\s*:\s*)([^;}]+)/g,
								(_, pre: string, prop: string, colon: string, v: string) => pre + prop + colon + twoTone(v)
							);
					return;
				}
				const style = (node.attributes.style ?? '').split(';').filter((d) => d.trim());
				const opacity = [
					...Object.entries(node.attributes)
						.filter(([k]) => OPACITIES.has(k))
						.map(([, v]) => v),
					...style
						.map((d) => d.split(':'))
						.filter(([k]) => OPACITIES.has(k.trim()))
						.map(([, v]) => v)
				].reduce((a, v) => a * parseFloat(v), 1);
				if (opacity < 0.5) {
					parent.children = parent.children.filter((c) => c !== node);
					return;
				}
				for (const k of Object.keys(node.attributes)) {
					if (COLOURS.has(k)) node.attributes[k] = twoTone(node.attributes[k]);
					else if (OPACITIES.has(k)) delete node.attributes[k];
				}
				if (!style.length) return;
				const kept = style.flatMap((d) => {
					const [k, ...v] = d.split(':');
					if (OPACITIES.has(k.trim())) return [];
					return [COLOURS.has(k.trim()) ? `${k}:${twoTone(v.join(':'))}` : d];
				});
				if (kept.length) node.attributes.style = kept.join(';');
				else delete node.attributes.style;
			}
		}
	})
};

const CONFIG: Config = {
	multipass: true,
	floatPrecision: 2,
	plugins: [{ name: 'preset-default', params: { overrides: { removeViewBox: false } } }, twoTones]
};

const licences = new Map<string, string[]>();
for (const eras of Object.values((JSON.parse(readFileSync(INDEX, 'utf8')) as Index).forms))
	for (const forms of Object.values(eras))
		for (const f of forms) licences.set(f.file, [...(licences.get(f.file) ?? []), f.licence]);

let before = 0,
	after = 0,
	changed = 0;
const kept: string[] = [];
for (const file of readdirSync(DIR)
	.filter((f) => f.endsWith('.svg'))
	.sort()) {
	const path = join(DIR, file);
	const src = readFileSync(path, 'utf8');
	before += src.length;
	const ls = licences.get(file) ?? [];
	if (!ls.length || !ls.every((l) => FREE.has(l))) {
		kept.push(`${file} (${ls.join(', ') || 'not in historical.json'})`);
		after += src.length;
		continue;
	}
	const out = optimize(src, { path, ...CONFIG }).data;
	after += out.length;
	if (out !== src) {
		writeFileSync(path + '.tmp', out);
		renameSync(path + '.tmp', path);
		changed++;
	}
}
console.log(`${changed} files rewritten, ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
if (kept.length) console.log(`left as they are, for their licence:\n  ${kept.join('\n  ')}`);
