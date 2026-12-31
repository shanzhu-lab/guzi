/**
 * A contact sheet: one HTML file of plain SVGs, the fixed panel of graphs in rows, the presets side
 * by side, each drawn in a real box of the view. Same colours per edge kind as `RefGraph.svelte`,
 * nothing more.
 *
 *   node sheet.mjs --view Z|G --presets DEFAULT,<a>,<b> [--box laptop]
 */
import { characterOf } from '../../src/lib/data.ts';
import { explore, ladders, prune, type EdgeKind, type Graph, type LayoutParams } from '../../src/lib/graph.ts';
import { BOXES, type Item, type View } from './corpus.ts';
import { flag, loadGuzi } from './load.ts';
import * as m from './metrics.ts';
import { corpus, preset, save } from './store.ts';

const COLOUR: Record<EdgeKind, string> = {
	signifikum: '#b3261e',
	phonetikum: '#1d5f7a',
	beides: '#6a3d8f',
	komponente: '#c08400',
	vereinfacht: '#1f1a17',
	ref: '#6b625a',
	mention: '#6b625a'
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function svg(g: Graph, box: m.Box): string {
	const pad = m.R + 14;
	const xs = g.nodes.map((n) => n.x);
	const ys = g.nodes.map((n) => n.y);
	const a = box.w / box.h;
	const short = Math.max(
		(Math.max(...xs) - Math.min(...xs) + 2 * pad) / a,
		Math.max(...ys) - Math.min(...ys) + 2 * pad,
		300 / Math.min(a, 1)
	);
	const [w, h] = [short * a, short];
	const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
	const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
	const thin = Math.max(1, w / box.w);
	const rungs = new Set(ladders(g.edges).flatMap((l) => [l.L, l.S, l.l, l.s]));
	const lines = g.edges
		.map((e) => {
			const dash = e.kind === 'mention' ? ` stroke-dasharray="${4 * thin} ${4 * thin}" opacity="0.65"` : '';
			return `<line x1="${e.source.x.toFixed(1)}" y1="${e.source.y.toFixed(1)}" x2="${e.target.x.toFixed(1)}" y2="${e.target.y.toFixed(1)}" stroke="${COLOUR[e.kind]}" stroke-width="${1.5 * thin}"${dash}/>`;
		})
		.join('');
	const circles = g.nodes
		.map((n) => {
			const fill = n.step !== null ? '#f3d9d4' : '#fffdf8';
			const ring = rungs.has(n) ? '#1f1a17' : '#e4dccf';
			return `<g transform="translate(${n.x.toFixed(1)},${n.y.toFixed(1)})"><circle r="${m.R}" fill="${fill}" stroke="${ring}" stroke-width="1.5"/><text dy="0.35em" text-anchor="middle" font-size="20">${esc(n.c.char)}</text></g>`;
		})
		.join('');
	const view = `${cx - w / 2} ${cy - h / 2} ${w} ${h}`;
	return `<svg width="${box.w}" height="${box.h}" viewBox="${view}">${lines}${circles}</svg>`;
}

function layout(guzi: ReturnType<typeof loadGuzi>, params: LayoutParams, item: Item, box: m.Box): Graph {
	const opts = { aspect: box.step, params };
	if (item.view === 'Z') return explore(guzi, [item.rank], opts);
	const g = explore(guzi, item.trail, opts);
	return item.pruned ? prune(g, item.trail) : g;
}

const guzi = loadGuzi();
const view = flag('view', 'Z') as View;
const names: string[] = flag('presets', 'DEFAULT').split(',');
const presets = names.map(preset);
const box = BOXES[view].find((b) => b.name === flag('box', 'laptop'))!;
const panel = view === 'Z' ? corpus().zPanel : corpus().gPanel;

const rows = panel.map((item) => {
	const cells = presets.map((p) => {
		const g = layout(guzi, p, item, box);
		const cross = m.crossings(g);
		const over = m.overNode(g);
		const cos = m.ladderScores(g).map((l) => l.cos.toFixed(2));
		const note = `${cross.count} crossings · ${over} over a node${cos.length ? ` · ladders cos ${cos.join(' ')}` : ''}`;
		return `<td>${svg(g, box)}<div class="note">${note}</div></td>`;
	});
	const title =
		item.view === 'Z'
			? item.name
			: item.trail.map((r) => characterOf(guzi, r)!.char).join(' · ') + (item.pruned ? ' (pruned)' : '');
	return `<tr><th>${esc(title)}<br><small>${item.view === 'Z' ? `${item.nodes} nodes` : item.sort}</small></th>${cells.join('')}</tr>`;
});

const html = `<!doctype html><meta charset="utf-8"><title>Contact sheet ${view}</title>
<style>
body { font: 13px system-ui, sans-serif; background: #faf6ef; color: #1f1a17; margin: 16px; }
table { border-collapse: separate; border-spacing: 12px; }
th { text-align: left; vertical-align: top; font-size: 20px; font-weight: normal; }
td { vertical-align: top; }
svg { background: #fffdf8; border: 1px solid #e4dccf; border-radius: 8px; display: block; }
text { font-family: "Noto Serif SC", "Songti SC", serif; fill: #1f1a17; }
.note { color: #6b625a; margin-top: 4px; }
</style>
<h1>${view}, box ${box.name} (${box.w} × ${box.h}, step ${box.step})</h1>
<table><tr><th></th>${names.map((n) => `<th>${esc(n)}</th>`).join('')}</tr>${rows.join('\n')}</table>`;
save(`sheet-${view}-${box.name}.html`, html);
console.log(`written ${`scripts/layout/out/sheet-${view}-${box.name}.html`}`);
