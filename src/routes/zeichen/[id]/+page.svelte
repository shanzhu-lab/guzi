<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		isBound,
		meaningOf,
		nodeOfGlyph,
		partKind,
		partOrder,
		partsAs,
		randomCharacter,
		readingOf,
		type Character,
		type Component,
		type KindType,
		type PartKind,
		type Subcomponent
	} from '$lib/data';
	import { strokesOf, type Strokes } from '$lib/strokes';
	import { explore, ZEICHEN } from '$lib/graph';
	import { Share } from '$lib/share.svelte';
	import DictCard from '$lib/components/DictCard.svelte';
	import DictIcon from '$lib/components/DictIcon.svelte';
	import Dice from '$lib/components/Dice.svelte';
	import HistoricalStrip from '$lib/components/HistoricalStrip.svelte';
	import Prose from '$lib/components/Prose.svelte';
	import StrokeGlyph from '$lib/components/StrokeGlyph.svelte';
	import RefGraph from '$lib/components/RefGraph.svelte';
	import ShareIcon from '$lib/components/ShareIcon.svelte';

	let { data } = $props();
	const guzi = $derived(data.guzi);
	const c = $derived(data.character);

	const to = (rank: number) => resolve('/zeichen/[id]', { id: String(rank) });
	// a node of the graph leads to its entry, a long form to its short form's (還 to 还), one other
	// than this where it has more than one
	const nodeHref = (rank: number) => {
		if (rank > 0) return to(rank);
		const short = guzi.long.get(rank)?.short;
		const s = short?.find((s) => s !== c) ?? short?.[0];
		return s ? to(s.rank) : undefined;
	};

	// neighbours in frequency order; ranks have gaps, so step through the list, not the numbers
	const index = $derived(guzi.characters.indexOf(c));
	const prev = $derived<Character | undefined>(guzi.characters[index - 1]);
	const next = $derived<Character | undefined>(guzi.characters[index + 1]);

	const hsk = $derived(guzi.hsk.get(c.rank));

	const share = new Share();

	// the shape of the graph's box, which the layout spreads out to fit
	let aspect = $state<number>();

	const links = $derived(guzi.links.get(c.rank)!);
	// the graph shows the neighbourhood; without one there is nothing to draw
	const connected = $derived(
		[links.parts, links.partsIn, links.refs, links.refsIn, links.mentions].some((l) => l.length > 0)
	);
	const graph = $derived(
		connected ? explore(guzi, [c.rank], { mentionsIn: false, unfold: true, aspect, params: ZEICHEN }) : null
	);
	// The entries the character is a part of, by what it does there, and those that merely mention
	// it, each in the order of Guder's list. A part with both roles is in both lists. Long forms
	// have no entry to go to, and a mere Komponente is left to the graph.
	const partIn = (...kinds: PartKind[]) =>
		links.partsIn.filter((r) => guzi.links.get(r)!.parts.some((p) => p.rank === c.rank && kinds.includes(p.kind)));
	const used = $derived(
		[
			{ label: 'Signifikum in', ranks: partIn('signifikum', 'beides'), lit: true },
			{ label: 'Phonetikum in', ranks: partIn('phonetikum', 'beides'), lit: true },
			{ label: 'Erwähnt in', ranks: links.mentionsIn, lit: false }
		]
			.map(({ label, ranks, lit }) => ({
				label,
				lit,
				entries: ranks
					.filter((r) => r > 0)
					.toSorted((a, b) => a - b)
					.map((r) => guzi.byRank.get(r)!)
			}))
			.filter(({ entries }) => entries.length)
	);

	// the character under the pointer, in the graph or in the lists; the graph's caption tells about
	// it, and about one it does not hold as well
	let hovered = $state<number | null>(null);
	const previewed = $derived(
		hovered === null || graph?.nodes.some((n) => n.c.rank === hovered) ? null : (guzi.byRank.get(hovered) ?? null)
	);

	// the parts as their pills and strokes come, the way view Z and the hover card both show them
	const order = $derived(partOrder(c));

	interface Pill {
		/**
		 * The part as its pill shows it: one Guder names by its meaning alone with the glyph the IDS
		 * finds for it (女 for 愧's „Frau“), or else the one the review gives it (又 for 有's „Hand“).
		 */
		comp: Component;
		/** Which component it is, or which one a part of a part belongs to. */
		i: number;
		/** A part of the component, as Guder takes it apart further: 癶 in 泼's 發. */
		sub: Subcomponent | null;
		/** What it is shown coming from, before an arrow: 止 → 土 in 寺. */
		from: string | null;
		/**
		 * The parts of its full form it is shown made of, where they light no stroke of either glyph:
		 * 彳+止 → 辵 → 辶 in 道.
		 */
		of: string[] | null;
	}
	// Each component in turn, the parts Guder names of it right after it. Two or more parts of the
	// full form of a reduced one go into its pill instead, also where he names them as the reduced
	// one's (彳+止 → 辵 → 辶 in 道, 述 and 从), and so do those of one the review folds (止+𠤎 → 此 in
	// 些): in the order the glyph is written, each as it was before it took today's shape (𠤎, not 匕).
	// Where one of them is not in the glyph, as Guder gives them (氏+口 → 舌 in 话).
	const firstOf = (s: Subcomponent) => (s.strokes?.length ? Math.min(...s.strokes) : Number.MAX_SAFE_INTEGER);
	const pills = $derived<Pill[]>(
		order.flatMap((i) => {
			const comp = c.components[i];
			const glyph = comp.char ? null : (c.ids?.glyphs?.[i] ?? comp.glyph ?? null);
			const shown = glyph ? { ...comp, char: glyph } : comp;
			// none where it is the glyph shown already (要's 𦥑, the glyph the review gives the hands)
			const from = c.ids?.from?.[i] ?? null;
			const subs = (c.subcomponents ?? []).filter((s) => s.of === i);
			const folded =
				subs.length > 1 &&
				subs.every((s) => s.char) &&
				(!!comp.fold || (!!comp.full && subs.every((s) => s.parent === comp.full || s.parent === comp.char)));
			const own = {
				comp: shown,
				i,
				sub: null,
				from: from !== shown.char ? from : null,
				of: folded
					? (subs.every((s) => s.strokes?.length) ? subs.toSorted((a, b) => firstOf(a) - firstOf(b)) : subs).map(
							(s) => s.full ?? s.char!
						)
					: null
			};
			return [own, ...(folded ? [] : subs.map((s) => ({ comp: s, i, sub: s, from: null, of: null })))];
		})
	);

	// Today's glyph and the long form beside it, each drawn stroke by stroke once its outlines are
	// in (till then, or where Make Me a Hanzi lacks it, set in the font), each part's strokes in its
	// pill's colour: none for a part the glyph does not have, or one not found among its strokes.
	let outlines = $state<Strokes | null>(null);
	$effect(() => {
		let live = true;
		strokesOf(c.rank).then((s) => {
			if (live) outlines = s;
		});
		return () => (live = false);
	});
	const mine = $derived(outlines?.char === c.char ? outlines : null);

	// where a part leads: to its own entry, where it has one worth going to
	function entryOf({ comp }: Pill) {
		const target = guzi.partOf(comp);
		return comp.char && target && target !== c && !isBound(target) ? target : undefined;
	}
	const linkOf = (pill: Pill) => {
		const target = entryOf(pill);
		return target && to(target.rank);
	};
	// In the long form a part leads to what it is there, where that is another entry: 這's 言, not
	// 这's 文. 門 in 們 leads to 门, whose long form it is.
	function longLinkOf(pill: Pill) {
		const glyph = pill.sub ? null : c.ids?.longGlyphs?.[pill.i];
		const target = glyph && glyph !== pill.comp.char ? nodeOfGlyph(guzi, glyph) : undefined;
		return target && target.rank > 0 && target !== c ? to(target.rank) : linkOf(pill);
	}

	interface Plate {
		glyph: string;
		lang: 'zh-Hans' | 'zh-Hant';
		drawn: string[] | null;
		/**
		 * The strokes of each pill, in their order. Those of a part of a part are among its
		 * component's, and are drawn over them only while it is pointed at.
		 */
		strokes: number[][];
		/** The strokes no part of Guder's takes. */
		loose: number[];
		/** The glyph a part has here, for its tooltip: 言 in 這, where 这 has 文. */
		label: (pill: Pill) => string | null | undefined;
		href: (pill: Pill) => string | undefined;
	}
	function plate(
		glyph: string,
		lang: Plate['lang'],
		drawn: string[] | null,
		of: (number[] | null)[] | null | undefined,
		ofSub: (sub: Subcomponent) => number[] | null | undefined,
		label: Plate['label'],
		href: Plate['href']
	): Plate {
		const strokes = pills.map(({ i, sub }) => (sub ? ofSub(sub) : of?.[i]) ?? []);
		const taken = pills.flatMap(({ sub }, k) => (sub ? [] : strokes[k]));
		const loose = drawn ? drawn.map((_, k) => k).filter((k) => !taken.includes(k)) : [];
		return { glyph, lang, drawn, strokes, loose, label, href };
	}
	const today = $derived(
		plate(
			c.char,
			'zh-Hans',
			mine?.strokes ?? null,
			c.strokes,
			(s) => s.strokes,
			(pill) => pill.comp.char,
			linkOf
		)
	);
	// The long form is shown where it lights a part Guder writes of it, which today's glyph does
	// not show: 亻 and 固 in 個, where 个 has neither, the 寺 of 時 that 时 cut to 寸, the 發 of 潑
	// and the 癶 in it. Where it only has today's parts again (亻 in 們, 氵 in 淒), the full form of
	// a reduced Signifikum (言 in 說), or a part's own long form, which its pill writes already (車 ↓
	// 车 in 軍, 巠 ↓ 𢀖 in 經), the second glyph adds nothing.
	const writesLong = (i: number) => {
		const glyph = c.ids?.longGlyphs?.[i];
		const { char, full } = c.components[i];
		return !!glyph && glyph !== char && glyph === full && !(char && guzi.sameSignifikum(full, char));
	};
	const long = $derived(
		c.traditional &&
			(c.strokesLong?.some((ks, i) => ks?.length && (!c.strokes?.[i]?.length || writesLong(i))) ||
				c.subcomponents?.some((s) => s.strokesLong?.length && !s.strokes?.length))
			? plate(
					c.traditional,
					'zh-Hant',
					mine?.long?.char === c.traditional ? mine.long.strokes : null,
					c.strokesLong,
					(s) => s.strokesLong,
					(pill) => (pill.sub ? pill.comp.char : (c.ids?.longGlyphs?.[pill.i] ?? pill.comp.char)),
					longLinkOf
				)
			: null
	);
	// The other long form of two characters merged into one short form, where it lights a part
	// neither glyph before does: 髮 beside 發 for 发, with its 髟 and 犮.
	const shownBefore = (k: number) => !!(today.strokes[k].length || long?.strokes[k].length);
	const longer = $derived(
		Object.entries(c.strokesIn ?? {})
			.filter(([g]) => c.ids?.longIn?.includes(g) && mine?.in?.[g])
			.map(([g, of]) =>
				plate(
					g,
					'zh-Hant',
					mine!.in![g],
					of,
					() => null,
					(pill) => pill.comp.char,
					linkOf
				)
			)
			.filter((p) => pills.some(({ sub }, k) => !sub && p.strokes[k].length && !shownBefore(k)))
	);
	const longs = $derived([...(long ? [long] : []), ...longer]);

	/** What a glyph first meant, at the end of its gloss: 混's „; ursprünglich wohl: Flutwelle“. */
	const FIRST = /; (ursprünglich(?: wohl| auch| evtl\.)?|wohl ursprünglich|einst): (.+)$/;

	/** The row of a first sense, a hedge going with the sense: „urspr.“ and „wohl Flutwelle“. */
	function firstRow(first: string) {
		const [, label, sense] = first.match(FIRST)!;
		const hedge = label.match(/wohl|auch|evtl\./)?.[0];
		return { pinyin: [], label: label === 'einst' ? label : 'urspr.', gloss: hedge ? `${hedge} ${sense}` : sense };
	}

	/**
	 * The rows of the readings, each its pinyin or a label, and its gloss. Readings with the same
	 * gloss share a row (给's gěi / jǐ). A first sense has a row of its own, once, under the last
	 * reading that has it.
	 */
	const rows = $derived.by(() => {
		const senses = c.readings.map(({ pinyin, gloss }) => ({
			pinyin,
			gloss: (gloss ?? '').replace(FIRST, ''),
			first: gloss?.match(FIRST)?.[0] ?? null
		}));
		return [...new Set(senses.map((s) => s.gloss))].flatMap((gloss) => {
			const shared = senses.filter((s) => s.gloss === gloss);
			const firsts = [...new Set(shared.map((s) => s.first))]
				.filter((f) => f !== null)
				.filter((f) => senses.findLast((s) => s.first === f)!.gloss === gloss);
			return [{ pinyin: shared.map((s) => s.pinyin), label: '', gloss }, ...firsts.map(firstRow)];
		});
	});

	// The part under the pointer, on its pill or in either glyph: its pill deepens, and the others'
	// strokes go plain in both glyphs, so it stands out in each that has it (亻 in 们 and 們).
	let lit = $state<number | null>(null);

	const ROLE = { signifikum: 'Signifikum', phonetikum: 'Phonetikum', komponente: 'Komponente' };
	const FORM = { heute: null, traditionell: 'Langz.', historisch: 'hist.', japanisch: 'jap.' };
	// Of the 六書 only the picture and the sign say what the parts' pills do not: a 形聲 has its
	// Phonetikum and Signifikum there, a 會意 its parts. A 指事 is „Ideogramm“ (下, 上). The short
	// form's own type goes ahead of the long form's (国, 國), and 主's flame 丶 gives the sound as well.
	// A picture and its loan are one pill, which names the word it first wrote, as Guder
	// describes it: „Phonetisch entlehntes Piktogramm: yǒng/tǒng, Holzeimer, später 桶“. A loan of
	// a glyph that is no picture says the same alone: „Entlehnt: jiǎn, „schneiden“, später 剪“.
	const LOAN = {
		phonetic: 'Für ein gleich oder ähnlich klingendes Wort entlehnt',
		other: 'Für ein anderes Wort entlehnt'
	};
	const kindPill = $derived.by(() => {
		const k = c.kind;
		const drawn = (t?: KindType | null) => (t === '象形' || t === '指事' ? t : null);
		const shape = drawn(k?.short) ?? drawn(k?.type);
		const picture = !!shape;
		const noun = shape === '指事' ? 'Ideogramm' : 'Piktogramm';
		const loan = c.loan;
		if (!picture && !loan) return null;
		const long = picture && k!.short !== shape && !!k!.long;
		const unsure = loan?.certain === false || (picture && c.picture?.certain === false);
		let label = picture
			? loan
				? `${loan.phonetic ? 'Phonetisch entlehntes' : 'Entlehntes'} ${noun}`
				: noun
			: loan!.phonetic
				? 'Phonetisch entlehnt'
				: 'Entlehnt';
		// a noun keeps its capital after the colon, an adjective does not
		if (long) label = `Langzeichen: ${label === noun ? label : label[0].toLowerCase() + label.slice(1)}`;
		// a Piktogramm names what it shows (回's „Wasserstrudel“), an entlehntes the word it wrote
		const meaning = loan?.meaning ?? (picture ? c.picture?.meaning : undefined);
		const word = [loan?.pinyin?.join('/'), meaning].filter((x): x is string => !!x);
		const said = [
			picture &&
				(shape === '指事'
					? 'Ein Zeichen, das auf das Gemeinte zeigt'
					: k!.also
						? 'Ein Bild des Gemeinten, von dem ein Teil auch den Laut gibt'
						: 'Ein Bild des Gemeinten') + (long ? ', beim Langzeichen' : ''),
			loan && (loan.phonetic ? LOAN.phonetic : LOAN.other),
			unsure && 'von Guder als unsicher bezeichnet'
		].filter(Boolean);
		return {
			label: label + (unsure ? '?' : ''),
			word,
			later: loan?.later,
			hint: said.join(' · ')
		};
	});

	// „Komponente“ says no more than that it is a part — beside a named role it adds nothing
	const roles = (comp: Component) =>
		(comp.roles.length > 1 ? comp.roles.filter((r) => r !== 'komponente') : comp.roles)
			.map((r) => ROLE[r])
			.join(' & ') + (comp.certain ? '' : '?');
	// Beside its role, a Signifikum or a plain Komponente says what it means and a Phonetikum how it
	// reads: one shown coming from another glyph as that one does (止 → 土 zhǐ). A part without a
	// glyph already shows its meaning in place of one.
	// One with a wordy alternative (市's 丁/兮/„zweigeteiltes Tor“) says only Guder's own gloss.
	const glossOf = ({ comp }: Pill) =>
		comp.char && partKind(comp) !== 'phonetikum'
			? comp.alternative
				? (comp.meaning ?? null)
				: meaningOf(guzi, comp)
			: null;
	const soundOf = ({ comp, from }: Pill) => (comp.roles.includes('phonetikum') ? readingOf(guzi, c, comp, from) : null);

	// `shown` is the glyph the part is drawn as: in 這 its 言, of which it is no form of its own.
	// A pill with an arrow says the other form already, and every pill its long form (車 ↓ 车).
	function hint({ comp, from, of }: Pill, shown = comp.char) {
		const said = [
			comp.meaning && `„${comp.meaning}“`,
			comp.full && comp.full !== shown && !from && !of && `Form von ${comp.full}`
		];
		if (!comp.certain) said.push('von Guder als unsicher bezeichnet');
		if (comp.extra) said.push('bei Guder nicht genannt');
		return said.filter(Boolean).join(' · ') || undefined;
	}

	// What a pill writes before the glyph today's has, each with its arrow: what it came from (止 →
	// 土, and the full form after it where Guder writes the one → the other: 云 → 勹 → 冖, not 凝's
	// „仌 仒 → 冫“), the parts of its full form (彳+止 → 辵 → 辶), and the long form it was simplified
	// from, as he writes it (車 ↓ 车). The full form of a reduced one goes before it too where he
	// writes the one → the other (刀 → 刂, 𠤎 → 匕). Another glyph he gives it beside goes with the
	// older one, else with today's (𠔼/冃).
	const step = (from: string, full: string) => new RegExp(`${from}\\s*(?:/[^/]+/\\s*)?→\\s*${full}`).test(c.text);
	function written({ comp, from, of }: Pill) {
		const was = [
			of?.join('+'),
			from ?? (of && comp.full),
			from && from === comp.older && comp.full && comp.full !== comp.char && step(from, comp.full) ? comp.full : null,
			!from && !of && comp.full && comp.full !== comp.char && step(comp.full, comp.char!) ? comp.full : null
		].filter((g): g is string => !!g);
		const withVariant = (g: string) => (comp.variant ? `${g}/${comp.variant}` : g);
		const older = !!comp.older && was.includes(comp.older);
		return {
			before: [
				...was.map((g) => ({ glyph: g === comp.older ? withVariant(g) : g, arrow: '→', said: 'zu' })),
				...(comp.long && comp.long !== comp.char ? [{ glyph: comp.long, arrow: '↓', said: 'vereinfacht zu' }] : [])
			],
			glyph: older ? comp.char! : withVariant(comp.char!)
		};
	}

	function onKey(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === 'ArrowLeft' && prev) goto(to(prev.rank));
		if (e.key === 'ArrowRight' && next) goto(to(next.rank));
		if (e.key === 'r') goto(to(randomCharacter(guzi, c).rank));
	}
</script>

<svelte:head>
	<title>{c.char} {c.pinyin.join(', ')} – Guzi</title>
</svelte:head>

<svelte:window onkeydown={onKey} />

<nav class="pager" aria-label="Blättern nach Häufigkeit">
	{#if prev}
		<a href={to(prev.rank)} rel="prev" data-etymography={prev.rank} title="Vorheriges Zeichen (←)">
			← <span lang="zh-Hans">{prev.char}</span> <small>Nr. {prev.rank}</small>
		</a>
	{:else}<span></span>{/if}
	<button
		type="button"
		aria-label="Zufälliges Zeichen"
		title="Zufälliges Zeichen (R)"
		onclick={() => goto(to(randomCharacter(guzi, c).rank))}
	>
		<Dice />
	</button>
	{#if next}
		<a href={to(next.rank)} rel="next" data-etymography={next.rank} title="Nächstes Zeichen (→)">
			<small>Nr. {next.rank}</small> <span lang="zh-Hans">{next.char}</span> →
		</a>
	{:else}<span></span>{/if}
</nav>

<article>
	<div class="entry">
		<header class="hero">
			{#snippet drawing(p: Plate)}
				{#if p.drawn}
					{@const drawn = p.drawn}
					<!-- Make Me a Hanzi's square of 1024, y up from the baseline, 900 at the top -->
					<svg viewBox="0 0 1024 1024" aria-hidden="true">
						<g transform="scale(1, -1) translate(0, -900)">
							<!-- the strokes no part takes go plain as well, so that a part pointed at stands out
							     where it is the only one (門 in 關) -->
							<g class={['loose', lit !== null && 'faded']}>
								{#each p.loose as k (k)}<path d={drawn[k]} />{/each}
							</g>
							{#each p.strokes as ks, part (part)}
								{@const pill = pills[part]}
								{@const href = p.href(pill)}
								{@const cls = ['part', partKind(pill.comp), lit !== null && lit !== part && 'faded']}
								<!-- the pills are the way in for the keyboard, the strokes only for the pointer -->
								{#if pill.sub}
									<!-- a part of a part over its component's strokes, while it is pointed at -->
									{#if ks.length}
										<g class={[...cls, 'sub']} data-part={part} display={lit === part ? undefined : 'none'}>
											{#each ks as k (k)}<path d={drawn[k]} />{/each}
										</g>
									{/if}
								{:else if ks.length && href}
									<a
										{href}
										tabindex="-1"
										aria-label={p.label(pill)}
										onpointerenter={() => (lit = part)}
										onpointerleave={() => (lit = null)}
									>
										<title>{[p.label(pill), hint(pill, p.label(pill))].filter(Boolean).join(' ')}</title>
										<g class={cls} data-part={part}>
											{#each ks as k (k)}<path d={drawn[k]} />{/each}
										</g>
									</a>
								{:else if ks.length}
									<g class={cls} data-part={part}>
										{#each ks as k (k)}<path d={drawn[k]} />{/each}
									</g>
								{/if}
							{/each}
							<!-- a stroke two parts share (生's 丨, of 屮 and 土) is lit with either -->
							{#if lit !== null && !pills[lit]?.sub && p.strokes[lit]?.length}
								<g class={['part', partKind(pills[lit].comp), 'over']}>
									{#each p.strokes[lit] as k (k)}<path d={drawn[k]} />{/each}
								</g>
							{/if}
						</g>
					</svg>
					<span class="visually-hidden">{p.glyph}</span>
				{:else}
					{p.glyph}
				{/if}
			{/snippet}
			<!-- today's glyph first, being the headword, the long form beside it -->
			<div
				class={['glyphs', longs.length && 'pair', longs.length > 1 && 'stack']}
				style:--glyphs={longs.length + 1}
				style:--rows={longs.length * 2}
			>
				<h1 lang={today.lang}>{@render drawing(today)}</h1>
				{#each longs as p, k (p.glyph)}
					<p class="long" lang={p.lang}>{@render drawing(p)}</p>
					<p class="caption" style:--column={k + 2}>Langzeichen</p>
				{/each}
			</div>

			<div class="facts">
				<p class="rank">
					<!-- the icon carries it, in the card's corner. What became of the link still gets said,
					     for the moment it is worth saying. -->
					<button
						type="button"
						class="share"
						title="Link zu diesem Eintrag teilen"
						aria-label="Teilen"
						onclick={() => share.link()}
					>
						<!-- the word comes up on the mark's left, since the button hangs on its right edge:
						     that way the mark stays where it was tapped. Hugged tight, or the space would
						     stand between the two even with nothing to say. -->
						<span role="status" class:said={share.outcome !== null}
							>{share.outcome === 'copied'
								? 'Link kopiert'
								: share.outcome === 'failed'
									? 'Teilen nicht möglich'
									: ''}</span
						><ShareIcon done={share.outcome === 'copied'} />
					</button>
					<!-- the way out to view G, beside the share mark: only where there is a graph to go on with -->
					{#if graph}
						<a
							class="to-graph"
							href="{resolve('/graph')}?z={c.rank}"
							title="Im Graphen ansehen"
							aria-label="Im Graphen ansehen"><DictIcon kind="graph" /></a
						>
					{/if}
					Nr. {c.rank}
					{#if hsk}
						<span class="hsk" title="HSK 3.0 (2025), Stufe {hsk === 7 ? '7–9' : hsk}"
							>HSK {hsk === 7 ? '7–9' : hsk}</span
						>
					{/if}
				</p>
				{#if c.readings.length}
					<dl class="readings">
						{#each rows as { pinyin, label, gloss } (label + gloss)}
							<div>
								<dt>
									{#each pinyin as p, i (p)}{i ? '\u00a0/ ' : ''}<span class="pinyin">{p}</span>{/each}{label}
								</dt>
								<dd>{gloss}</dd>
							</div>
						{/each}
					</dl>
				{/if}
				{#if kindPill}
					<!-- a picture of what it means, and whether it is used for a word it was not made for, in
					     one pill: „Phonetisch entlehntes Piktogramm: xiǎng, „Schall, Echo““ -->
					<p class="kind">
						<span class="pill" title={kindPill.hint}
							><span>{kindPill.label}{kindPill.word.length ? ':' : ''}</span>{#if kindPill.word.length}<span
									class="meaning"
									>{kindPill.word.join(', ')}{#if kindPill.later}, später <span lang="zh">{kindPill.later}</span
										>{/if}</span
								>{/if}</span
						>
					</p>
				{/if}
				{#if pills.length}
					<ul class="components">
						{#each pills as pill, i (i)}
							{@const comp = pill.comp}
							{@const href = linkOf(pill)}
							{@const gloss = glossOf(pill)}
							{@const sound = soundOf(pill)}
							<li
								data-part={i}
								onpointerenter={() => (lit = i)}
								onpointerleave={() => (lit = null)}
								onfocusin={() => (lit = i)}
								onfocusout={() => (lit = null)}
							>
								<!-- the whole pill leads to the component, not just its glyph -->
								<svelte:element
									this={href ? 'a' : 'span'}
									{href}
									data-etymography={entryOf(pill)?.rank}
									class={['pill', partKind(comp), !comp.certain && 'uncertain', lit === i && 'lit']}
									title={hint(pill)}
								>
									{#if !comp.char}
										<span class="meaning">„{comp.meaning}“</span>
									{:else}
										<!-- what it came from, then what today's glyph has: 止 → 土, 彳+止 → 辵 → 辶, 囘/𠬸 → 回, 車 ↓ 车 -->
										{@const { before, glyph } = written(pill)}
										{#each before as was (was.glyph + was.arrow)}<span lang="zh">{was.glyph}</span><span
												class="arrow"
												aria-label={was.said}>{was.arrow}</span
											>{/each}<span lang="zh"
											>{glyph}{#if comp.alternative}/{/if}</span
										>{#if comp.alternative}<span class="meaning">„{comp.alternative}“</span>{/if}
									{/if}
									<span class="said">
										<span class="role">{roles(comp)}</span>
										{#if gloss}<span class="meaning">„{gloss}“</span>{/if}
										{#if sound}<span class="meaning">{sound}</span>{/if}
										{#if pill.sub}<span class="form">in <span lang="zh">{pill.sub.parent}</span></span>
										{:else if c.ids?.longIn?.[pill.i]}
											<!-- the long form of the other character merged into this one: 髮 for 发's 髟 -->
											<span class="form">Langz. <span lang="zh-Hant">{c.ids.longIn[pill.i]}</span></span>
										{:else if FORM[comp.form]}<span class="form">{FORM[comp.form]}</span>{/if}
									</span>
								</svelte:element>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</header>

		<section class="etymography" aria-label="Etymographie">
			<Prose {guzi} entry={c} />
		</section>
	</div>

	<HistoricalStrip glyphs={[c.char, c.traditional ?? null]} forms={guzi.historical} />

	{#if connected || used.length}
		<section
			class="network"
			aria-label={connected ? 'Verwandte Zeichen' : undefined}
			aria-labelledby={connected ? undefined : 'komponenten'}
		>
			{#if graph}
				<div class="graph">
					<RefGraph {graph} href={nodeHref} zoomable bind:aspect bind:hovered preview={previewed} />
				</div>
			{/if}
			{#if used.length}
				<div class="used">
					<h2 id="enthalten">Enthalten in</h2>
					<div class="lists">
						{#each used as { label, entries, lit } (label)}
							<div>
								<h3>{label}</h3>
								<ul>
									{#each entries as m (m.rank)}
										<li>
											<a
												href={to(m.rank)}
												data-etymography={m.rank}
												onpointerenter={() => (hovered = m.rank)}
												onpointerleave={() => (hovered = null)}
												onfocus={() => (hovered = m.rank)}
												onblur={() => (hovered = null)}
											>
												<!-- where it is a part, its strokes in the colour of what it does there -->
												<ruby lang="zh-Hans"
													>{#if lit}<StrokeGlyph entry={m} parts={partsAs(guzi, m, c)} />{:else}{m.char}{/if}<rt
														lang="zh-Latn-pinyin"
														data-pinyin={m.pinyin[0] ?? ''}
													></rt></ruby
												>
												<small>{m.rank}</small>
											</a>
										</li>
									{/each}
								</ul>
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</section>
	{/if}

	<!-- HanDeDict's, not Guder's: after all that is his, so the graph keeps the screen it fills -->
	<DictCard {guzi} {c} />
</article>

<style>
	.pager {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		margin-bottom: 1rem;
		font-size: var(--text-base);
	}
	.pager > :last-child {
		justify-self: end;
	}
	.pager a,
	.pager button {
		color: var(--muted);
		text-decoration: none;
	}
	.pager button {
		font: inherit;
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
	}
	.pager a:hover,
	.pager button:hover {
		color: var(--accent);
	}
	.pager [lang] {
		font-size: 1.15em;
		color: var(--ink);
	}

	small {
		font-size: var(--text-xs);
		color: var(--muted);
	}

	article {
		flex: 1 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
		width: 100%;
		max-width: 52rem;
		margin: 0 auto;
	}

	/* the head of the page and the etymography are one card, a line between them */
	.entry {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		/* so the plate keeps to the card's rounded corners */
		overflow: clip;
	}
	/* the glyphs on their own plate, the facts beside them */
	.hero {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		border-bottom: 1px solid var(--line);
	}
	.glyphs {
		--glyph: clamp(4.5rem, 3rem + 8vw, 7rem);
		/* the glyphs sit in the middle of their plate, however tall the facts make the card */
		display: grid;
		place-content: center;
		column-gap: 1.1rem;
		padding: 1.3rem 1.8rem;
		background: color-mix(in srgb, var(--ink) 3.5%, var(--surface));
		border-right: 1px solid var(--line);
	}
	/* the long form as large as today's glyph, beside it on the same line */
	.glyphs.pair {
		grid-template-columns: repeat(var(--glyphs), auto);
	}
	/* Two long forms, of two characters merged into one short form (发: 發 and 髮), one over the
	   other beside today's glyph, and smaller, so that the two stand no taller than it does. */
	.glyphs.stack {
		grid-template-columns: auto auto;
		align-items: center;
	}
	.glyphs.stack h1 {
		grid-row: 1 / span var(--rows);
	}
	.glyphs.stack .long,
	.glyphs.stack .caption {
		grid-row: auto;
		grid-column: 2;
	}
	.glyphs.stack .long {
		font-size: calc(var(--glyph) * 0.6);
	}
	h1,
	.long {
		grid-row: 1;
		margin: 0;
		font-size: var(--glyph);
		font-weight: 400;
		line-height: 1;
	}
	/* under the long form, set as the captions of the historical strip are */
	.caption {
		grid-row: 2;
		grid-column: var(--column);
		margin: 0.3rem 0 0;
		font-size: var(--text-xs);
		line-height: 1.2;
		text-align: center;
	}

	/* Each glyph stroke by stroke, a square of the em as the font's glyph is, each part in its
	   pill's colour and the strokes no part of Guder's takes in the ink's. */
	.glyphs svg {
		display: block;
		width: 1em;
		height: 1em;
		fill: var(--ink);
	}
	.part {
		--kind: var(--accent);
		fill: var(--kind);
		transition: fill 0.15s;
	}
	.part.phonetikum {
		--kind: var(--phon);
	}
	.part.beides {
		--kind: var(--both);
	}
	.part.komponente {
		--kind: var(--comp);
	}
	/* while another part is pointed at, grey (not the colour of the link round it) */
	.loose {
		transition: fill 0.15s;
	}
	.part.faded,
	.loose.faded {
		fill: color-mix(in srgb, var(--muted) 45%, var(--surface));
	}
	/* a part of a part, in its own colour over its component's grey strokes */
	.part.sub,
	.part.over {
		fill: var(--kind);
		pointer-events: none;
	}

	/* the facts read down from the card's top, the rank line close under its rim */
	.facts {
		display: grid;
		align-content: start;
		gap: 0.9rem;
		padding: 0.7rem 1.6rem 1.3rem;
	}
	.rank {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.rank > span {
		font-weight: 400;
		color: var(--muted);
	}
	/* the HSK level, on the rank's line but off in the card's corner */
	.rank .hsk {
		float: right;
		margin-left: 1rem;
	}
	.readings {
		margin: 0;
		display: grid;
		grid-template-columns: fit-content(45%) minmax(0, 1fr);
		gap: 0.35rem 1rem;
		align-items: baseline;
		align-content: start;
	}
	.readings div {
		display: contents;
	}
	dt {
		font-size: var(--text-xl);
		color: var(--muted);
	}
	dt .pinyin {
		color: var(--accent);
	}
	dd {
		margin: 0;
	}

	.components {
		list-style: none;
		margin: 0;
		/* a hairline sets the components apart from the readings above them */
		padding: 0.9rem 0 0;
		border-top: 1px solid var(--line);
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.components li {
		display: flex;
	}
	/* the radius rounds a pill of one line off whole, and one of two at the corners */
	.pill {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: var(--text-sm);
		padding: 0.1rem 0.7rem 0.1rem 0.5rem;
		border-radius: 1.2rem;
		background: var(--accent-soft);
		color: var(--accent);
		/* room for the dashed rim of an uncertain part, so it doesn't shift */
		border: 1px solid transparent;
	}
	.pill.phonetikum {
		background: var(--phon-soft);
		color: var(--phon);
	}
	.pill.beides {
		background: var(--both-soft);
		color: var(--both);
	}
	.pill.komponente {
		background: var(--comp-soft);
		color: var(--comp-ink);
	}
	/* Guder hedges („wohl“, „Phonetikum?“) */
	.pill.uncertain {
		border-style: dashed;
		border-color: currentColor;
	}
	/* Too long for its line, a pill breaks between what it says, never inside its role, and the
	   next line starts under the role: „Ring, rund“ huán go under „Phonetikum & Signifikum“. */
	.components .said {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: inherit;
	}
	.components .role {
		white-space: nowrap;
	}
	/* only to be seen in an older or other form of the character */
	.components .form {
		color: var(--muted);
	}
	/* the type opens the components' part of the card, under their hairline, in pills of no
	   colour of their own: they say what the glyph is, not what a part does */
	.kind {
		margin: 0;
		padding: 0.9rem 0 0;
		border-top: 1px solid var(--line);
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.kind .pill {
		flex-wrap: wrap;
		background: var(--line);
		color: var(--muted);
	}
	.kind .meaning {
		color: var(--ink);
	}
	.kind + .components {
		margin-top: 0.4rem;
		padding-top: 0;
		border-top: 0;
	}
	.components .meaning {
		color: var(--ink);
	}
	.components .arrow {
		margin: 0 -0.15rem;
		color: var(--muted);
	}
	.components .form [lang] {
		font-size: inherit;
		color: inherit;
	}
	.components [lang] {
		font-size: var(--text-xl);
		color: var(--ink);
		text-decoration: none;
	}
	/* a glyph never breaks from the other forms it is written with (囘/𠬸, 彳+止): a narrow pill
	   would stack them, as CJK may break between any two glyphs */
	.pill > [lang] {
		white-space: nowrap;
	}
	a.pill {
		text-decoration: none;
	}
	/* a shade deeper in the pill's own colour, whichever that is, also with its box under the pointer */
	a.pill:hover,
	a.pill.lit {
		background-image: linear-gradient(
			color-mix(in srgb, currentColor 12%, transparent),
			color-mix(in srgb, currentColor 12%, transparent)
		);
	}

	h2 {
		font-size: var(--text-sm);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
		margin-bottom: 0.75rem;
	}
	/* quieter still than the filled pill further down: bare marks, the share mark since it leaves
	   the page as it is, the graph's beside it to match */
	.share,
	.to-graph {
		/* off in the card's corner, right of the HSK level: a line of the rank's high, the mark
		   in its middle, as the level's letters are */
		float: right;
		height: 1lh;
		display: flex;
		align-items: center;
		padding: 0 0.2rem;
		font: inherit;
		color: var(--muted);
		background: none;
		border: none;
		border-radius: 999px;
		cursor: pointer;
	}
	.share {
		margin: 0 -0.2rem 0 0.3rem;
	}
	.to-graph {
		margin-left: 0.6rem;
	}
	.share:hover,
	.share:focus-visible,
	.to-graph:hover,
	.to-graph:focus-visible {
		color: var(--accent);
	}
	/* the word only ever appears as an answer, and takes its distance only then */
	.share .said {
		margin-right: 0.4rem;
		font-size: var(--text-sm);
		/* shorter than the mark, so that saying something does not nudge it down a line's leading */
		line-height: 1;
	}

	.etymography {
		padding: 1.4rem 1.6rem;
	}
	/* the network takes whatever the screen has left, so the page needs no scrolling */
	.network {
		flex: 1 0 auto;
		display: flex;
		flex-direction: column;
	}
	.graph {
		--caption-inset: 1.6rem;
		flex: 1 0 18rem;
		display: grid;
		grid-template-rows: minmax(0, 1fr);
	}
	/* under the graph, a card of its own like the others */
	.used {
		margin-top: 0.875rem;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius);
		padding: 1rem 1.6rem 1.2rem;
		box-shadow: var(--shadow);
	}
	.network > .used:first-child {
		margin-top: 0;
	}
	/* The lists side by side where they fit, each on a line of its own where it does not: one
	   too long for the line takes the whole of it and breaks its tiles instead. A hairline
	   stands between two lists, beside or above. Each list has one on its left and one over its
	   tiles, and those on the card's first line and left edge are pushed out over it and cut
	   off. The lists fill their line, so a line on top runs across all of it. */
	.lists {
		--apart: 1.6rem;
		--under: 0.9rem;
		display: flex;
		flex-wrap: wrap;
		gap: var(--under) var(--apart);
		margin: calc(-1 * var(--under) - 1px) 0 0 calc(-1 * var(--apart) - 1px);
		/* with room to spare, as the lines fall between pixels: the first label and tiles are
		   further in still, their focus rings too */
		clip-path: inset(0.5rem -1rem -1rem 0.5rem);
	}
	.lists > div {
		position: relative;
		flex: 1 1 auto;
		min-width: 0;
		padding: calc(var(--under) + 1px) 0 0 var(--apart);
		border-left: 1px solid var(--line);
	}
	.lists > div::before {
		content: '';
		position: absolute;
		top: 0;
		left: var(--apart);
		right: 0;
		border-top: 1px solid var(--line);
	}
	/* each list under a label of its own, in the muted small type of the HSK level */
	.used h3 {
		margin: 0 0 0.4rem;
		font-size: var(--text-sm);
		font-weight: 400;
		color: var(--muted);
	}
	.used ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	/* the syllable over the glyph, the number in Guder's list under it */
	.used a {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 2.6rem;
		padding: 0.3rem 0.3rem 0.2rem;
		border-radius: 7px;
		color: var(--ink);
		text-decoration: none;
		background: color-mix(in srgb, var(--ink) 4%, transparent);
	}
	/* the glyph as large as a word in the dictionary card below. The syllable is stacked over it by
	   flexbox, not by ruby layout, which in Safari sets a drawn glyph over its syllable */
	.used ruby {
		display: flex;
		flex-direction: column-reverse;
		align-items: center;
		font-size: var(--text-2xl);
		line-height: 1.1;
	}
	/* a drawn glyph is a square of the em: the rest of the line, as the font's glyph has it */
	.used ruby :global(.glyph) {
		margin-block: 0.05em;
	}
	.used rt {
		display: block;
		font-family: var(--font-ui);
		font-size: var(--text-xs);
		line-height: 1.2;
		color: var(--accent);
	}
	/* drawn from the attribute, not the text: a copied glyph is the glyph alone */
	.used rt::before {
		content: attr(data-pinyin);
	}
	.used small {
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
	}
	.used a:hover,
	.used a:focus-visible {
		background: var(--accent-soft);
		color: var(--accent);
	}

	@media (max-width: 40rem) {
		.etymography {
			padding: 1.1rem 1.1rem;
		}
		.facts {
			padding: 0.6rem 1.1rem 1.1rem;
		}
		/* and on a phone, as large as the word there too */
		.used ruby {
			font-size: 1.6rem;
		}
	}

	/* A phone: the card and the etymography are to fit on one screen for nearly every character.
	   The plate shrinks and keeps only the rank and the readings beside it, while the components
	   run the card's whole width underneath — so the facts dissolve into the card's own grid. */
	@media (max-width: 34rem) {
		/* the pager closes up under the header, and its line is no taller than its glyphs — but it
		   keeps a little air to the card, where the thumb is aiming */
		.pager {
			margin: -0.4rem 0 0.7rem;
			line-height: 1.2;
		}
		/* still a finger high to the touch: the padding reaches into the air around the line */
		.pager a,
		.pager button {
			padding-block: 0.6rem;
			margin-block: -0.6rem;
		}
		article {
			gap: 0.5rem;
		}
		.used {
			margin-top: 0.5rem;
		}
		.hero {
			grid-template-rows: auto 1fr auto;
		}
		.facts {
			display: contents;
		}
		.glyphs {
			--glyph: 5rem;
			grid-row: 1 / 3;
			padding: 0.6rem 0.7rem;
		}
		/* Two glyphs side by side would leave the readings a strip too narrow for a gloss: the long
		   form goes under today's glyph, as the plate spans the first rows on a phone anyway. */
		.glyphs.pair {
			grid-template-columns: auto;
			row-gap: 0.5rem;
		}
		h1,
		.long {
			grid-row: auto;
		}
		.caption {
			grid-row: auto;
			grid-column: 1;
			margin-top: -0.2rem;
		}
		/* the phone has all of them one under the other anyway */
		.glyphs.stack h1,
		.glyphs.stack .long,
		.glyphs.stack .caption {
			grid-row: auto;
			grid-column: 1;
		}
		.glyphs.stack .long {
			font-size: var(--glyph);
		}
		.rank {
			grid-column: 2;
			padding: 0.5rem 0.9rem 0;
			font-size: var(--text-xs);
		}
		.readings {
			grid-column: 2;
			gap: 0.15rem 0.7rem;
			padding: 0.4rem 0.9rem 0.7rem;
			line-height: 1.35;
		}
		dt {
			font-size: var(--text-lg);
		}
		/* beside the plate a gloss has little width: a long word breaks, and does not run out */
		dd {
			hyphens: auto;
			overflow-wrap: anywhere;
		}
		/* under the plate, the card's whole width, as the components below it */
		.kind {
			grid-column: 1 / -1;
			padding: 0.55rem 0.7rem 0;
			gap: 0.3rem;
		}
		.kind + .components {
			margin-top: 0;
			padding-top: 0.3rem;
		}
		.components {
			grid-column: 1 / -1;
			gap: 0.3rem;
			padding: 0.55rem 0.7rem 0.6rem;
		}
		.pill {
			gap: 0.3rem;
			font-size: var(--text-xs);
			line-height: 1.4;
			padding: 0.05rem 0.55rem 0.05rem 0.4rem;
		}
		.components [lang] {
			font-size: var(--text-lg);
		}
		.etymography {
			--prose-size: var(--text-base);
			--prose-leading: 1.6;
			padding: 0.8rem 1rem 0.9rem;
		}
	}

	/* An old, small phone: the plate gives the readings some of its width back. */
	@media (max-width: 22rem) {
		.glyphs {
			--glyph: 4rem;
		}
	}
	/* narrower still, and a reading's gloss goes under its pinyin */
	@media (max-width: 17rem) {
		.readings {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
