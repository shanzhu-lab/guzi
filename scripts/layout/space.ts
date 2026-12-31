/**
 * The search space: a point of the unit cube ↔ a `LayoutParams`. The hierarchy of the tiers is
 * built in — every further tier is at least as long and at most as strong as the one before — so
 * every point of the space respects it, and the search is over how much the tiers differ.
 */
import { DEFAULT, type LayoutParams } from '../../src/lib/graph.ts';
import type { View } from './corpus.ts';

/** The structural questions of step 5, answered apart from the tuning. */
export interface Variant {
	seedLadders: boolean;
	ladder: boolean;
	direction: boolean;
	clearance: boolean;
}

export const VARIANTS: Record<string, Variant> = {
	params: { seedLadders: false, ladder: false, direction: false, clearance: false },
	seeding: { seedLadders: true, ladder: false, direction: false, clearance: false },
	ladder: { seedLadders: false, ladder: true, direction: false, clearance: false },
	direction: { seedLadders: false, ladder: false, direction: true, clearance: false },
	'direction+seeding': { seedLadders: true, ladder: false, direction: true, clearance: false }
};

/** A variant by its name, `+clearance` added or not: as the run of the variants prints them. */
export function variantOf(name: string, clearance = false): { name: string; variant: Variant } {
	const bare = name.replace(/\+clearance$/, '');
	if (!Object.hasOwn(VARIANTS, bare))
		throw new Error(`no variant ${name}: one of ${Object.keys(VARIANTS).join(', ')}, with +clearance or without`);
	const on = clearance || bare !== name;
	return { name: on ? `${bare}+clearance` : bare, variant: { ...VARIANTS[bare], clearance: on } };
}

interface Dim {
	key: string;
	lo: number;
	hi: number;
	/** Searched on a log scale: lengths, strengths. */
	log?: boolean;
	int?: boolean;
	get: (p: LayoutParams) => number;
	set: (p: LayoutParams, v: number) => void;
}

const dim = (key: string, lo: number, hi: number, get: Dim['get'], set: Dim['set'], opt: Partial<Dim> = {}): Dim => ({
	key,
	lo,
	hi,
	get,
	set,
	...opt
});

/**
 * The springs, as the search sees them: the first tier at `ratio` times the least distance the
 * collision allows, every further tier `1 + δ` times as long and `ρ` times as strong as the one before.
 */
const tiers: Dim[] = [
	dim(
		'd1/collision',
		1,
		2,
		(p) => p.springs[0].distance / (2 * p.collide),
		(p, v) => (p.springs[0].distance = v * 2 * p.collide)
	),
	dim(
		's1',
		0.1,
		2,
		(p) => p.springs[0].strength,
		(p, v) => (p.springs[0].strength = v),
		{ log: true }
	),
	...[1, 2, 3, 4].flatMap((k) => [
		dim(
			`δ${k + 1}`,
			0,
			1,
			(p) => p.springs[k].distance / p.springs[k - 1].distance - 1,
			(p, v) => (p.springs[k].distance = p.springs[k - 1].distance * (1 + v))
		),
		dim(
			`ρ${k + 1}`,
			0.2,
			1,
			(p) => p.springs[k].strength / p.springs[k - 1].strength,
			(p, v) => (p.springs[k].strength = p.springs[k - 1].strength * v)
		)
	])
];

// in the order they are applied: the collision before the springs, which are measured by it
const common: Dim[] = [
	dim(
		'collide',
		24,
		42,
		(p) => p.collide,
		(p, v) => (p.collide = v)
	),
	...tiers,
	dim(
		'hub',
		0,
		1,
		(p) => p.hub,
		(p, v) => (p.hub = v)
	),
	dim(
		'charge',
		80,
		1500,
		(p) => -p.charge.strength,
		(p, v) => (p.charge.strength = -v),
		{ log: true }
	),
	// beyond 2000 the repulsion reaches across any of these pictures: that is ∞
	dim(
		'distanceMax',
		120,
		2000,
		(p) => Math.min(p.charge.distanceMax, 2000),
		(p, v) => (p.charge.distanceMax = v >= 2000 ? Infinity : v),
		{ log: true }
	),
	dim(
		'centre.x',
		0.004,
		0.2,
		(p) => p.centre.x,
		(p, v) => (p.centre.x = v),
		{ log: true }
	),
	dim(
		'centre.y',
		0.008,
		0.4,
		(p) => p.centre.y,
		(p, v) => (p.centre.y = v),
		{ log: true }
	),
	dim(
		'centre.aspect',
		0,
		1.5,
		(p) => p.centre.aspect,
		(p, v) => (p.centre.aspect = v)
	),
	dim(
		'ring.strength',
		0.02,
		1.5,
		(p) => p.ring.strength,
		(p, v) => (p.ring.strength = v),
		{ log: true }
	),
	dim(
		'ring.room',
		30,
		110,
		(p) => p.ring.room,
		(p, v) => (p.ring.room = v)
	),
	dim(
		'ring.least',
		60,
		200,
		(p) => p.ring.least,
		(p, v) => (p.ring.least = v)
	),
	dim(
		'ring.stretch',
		0,
		1,
		(p) => p.ring.stretch,
		(p, v) => (p.ring.stretch = v)
	),
	dim(
		'ring.flatten',
		0.3,
		1,
		(p) => p.ring.flatten,
		(p, v) => (p.ring.flatten = v)
	),
	dim(
		'ticks',
		120,
		450,
		(p) => p.ticks,
		(p, v) => (p.ticks = v),
		{ int: true }
	),
	dim(
		'heat.first',
		0.3,
		1,
		(p) => p.heat.first,
		(p, v) => (p.heat.first = v)
	)
];

const trail: Dim[] = [
	dim(
		'leg.distance',
		100,
		340,
		(p) => p.leg.distance,
		(p, v) => (p.leg.distance = v)
	),
	dim(
		'fan.radius',
		50,
		170,
		(p) => p.fan.radius,
		(p, v) => (p.fan.radius = v)
	),
	dim(
		'fan.angle',
		0.5,
		2,
		(p) => p.fan.angle,
		(p, v) => (p.fan.angle = v)
	),
	dim(
		'heat.later',
		0.15,
		1,
		(p) => p.heat.later,
		(p, v) => (p.heat.later = v)
	),
	dim(
		'heat.prune',
		0.2,
		1,
		(p) => p.heat.prune,
		(p, v) => (p.heat.prune = v)
	)
];

const forces = (v: Variant): Dim[] => [
	...(v.ladder
		? [
				dim(
					'ladder',
					0.02,
					1.5,
					(p) => p.ladder,
					(p, x) => (p.ladder = x),
					{ log: true }
				)
			]
		: []),
	...(v.direction
		? [
				dim(
					'direction',
					0.02,
					1.5,
					(p) => p.direction,
					(p, x) => (p.direction = x),
					{ log: true }
				)
			]
		: []),
	...(v.clearance
		? [
				dim(
					'clearance',
					0.05,
					3,
					(p) => p.clearance.strength,
					(p, x) => (p.clearance.strength = x),
					{ log: true }
				),
				dim(
					'clearance.margin',
					0,
					24,
					(p) => p.clearance.margin,
					(p, x) => (p.clearance.margin = x)
				),
				// from which share of the ticks on: run late only, where the picture is nearly at rest
				dim(
					'clearance.from',
					0,
					0.9,
					(p) => p.clearance.from / p.ticks,
					(p, x) => (p.clearance.from = Math.round(x * p.ticks))
				)
			]
		: [])
];

export class Space {
	readonly dims: Dim[];
	/** Dimensions held at the value of `base` rather than searched: screening found they move nothing. */
	readonly frozen: Set<string>;

	constructor(
		readonly view: View,
		readonly variant: Variant,
		readonly base: LayoutParams = DEFAULT,
		frozen: string[] = []
	) {
		this.dims = [...common, ...(view === 'G' ? trail : []), ...forces(variant)];
		this.frozen = new Set(frozen);
	}

	/** The dimensions that are searched. */
	get free(): Dim[] {
		return this.dims.filter((d) => !this.frozen.has(d.key));
	}

	private unit(d: Dim, v: number) {
		const x = d.log ? Math.log(v / d.lo) / Math.log(d.hi / d.lo) : (v - d.lo) / (d.hi - d.lo);
		return Math.min(1, Math.max(0, x));
	}

	private value(d: Dim, u: number) {
		const x = Math.min(1, Math.max(0, u));
		const v = d.log ? d.lo * (d.hi / d.lo) ** x : d.lo + x * (d.hi - d.lo);
		return d.int ? Math.round(v) : v;
	}

	/** The preset at a point of the cube of the free dimensions; the frozen ones as in `base`. */
	decode(u: number[]): LayoutParams {
		const p = structuredClone(this.base);
		p.seedLadders = this.variant.seedLadders;
		const at = new Map(this.free.map((d, i) => [d.key, u[i]]));
		// Frozen dimensions keep their value as the search sees it — a frozen δ keeps the ratio of
		// two tiers, not the length of the second one.
		const held = new Map(this.dims.map((d) => [d.key, d.get(this.base)]));
		for (const d of this.dims) d.set(p, at.has(d.key) ? this.value(d, at.get(d.key)!) : held.get(d.key)!);
		if (!this.variant.ladder) p.ladder = 0;
		if (!this.variant.direction) p.direction = 0;
		if (!this.variant.clearance) p.clearance = { strength: 0, margin: 0, from: 0 };
		return p;
	}

	/** The point of a preset, clamped into the bounds. */
	encode(p: LayoutParams): number[] {
		return this.free.map((d) => this.unit(d, d.get(p)));
	}

	/** A preset as the search sees it, for the log. */
	describe(p: LayoutParams): Record<string, number> {
		return Object.fromEntries(this.dims.map((d) => [d.key, Math.round(d.get(p) * 1000) / 1000]));
	}
}

/** Latin hypercube: `n` points, every dimension cut into `n` strata, each stratum hit once. */
export function hypercube(n: number, dims: number, rand: () => number): number[][] {
	const cols = Array.from({ length: dims }, () => {
		const perm = Array.from({ length: n }, (_, i) => i);
		for (let i = n - 1; i > 0; i--) {
			const j = Math.floor(rand() * (i + 1));
			[perm[i], perm[j]] = [perm[j], perm[i]];
		}
		return perm.map((k) => (k + rand()) / n);
	});
	return Array.from({ length: n }, (_, i) => cols.map((c) => c[i]));
}

/** JSON that keeps ∞, which the repulsion's reach is by default. */
export const toJSON = (x: unknown) => JSON.stringify(x, (_, v) => (v === Infinity ? 'Infinity' : v), '\t');
export const fromJSON = <T>(s: string): T => JSON.parse(s, (_, v) => (v === 'Infinity' ? Infinity : v));
