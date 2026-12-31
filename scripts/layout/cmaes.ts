/**
 * CMA-ES, the (μ/μ_w, λ) evolution strategy with covariance adaptation, after Hansen's tutorial
 * (arXiv:1604.00772). Minimises over the unit cube: a point outside is scored where it is
 * clamped to, plus its squared distance from the cube.
 */

/** Eigenvalues and eigenvectors (as columns) of a symmetric matrix, by Jacobi rotations. */
function eigen(a: number[][]): { values: number[]; vectors: number[][] } {
	const n = a.length;
	const m = a.map((r) => [...r]);
	const v: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
	for (let sweep = 0; sweep < 100; sweep++) {
		let off = 0;
		for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += m[i][j] ** 2;
		if (off < 1e-22) break;
		for (let p = 0; p < n; p++) {
			for (let q = p + 1; q < n; q++) {
				if (Math.abs(m[p][q]) < 1e-300) continue;
				const theta = (m[q][q] - m[p][p]) / (2 * m[p][q]);
				const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
				const c = 1 / Math.sqrt(t * t + 1);
				const s = t * c;
				for (let k = 0; k < n; k++) {
					const [mkp, mkq] = [m[k][p], m[k][q]];
					m[k][p] = c * mkp - s * mkq;
					m[k][q] = s * mkp + c * mkq;
				}
				for (let k = 0; k < n; k++) {
					const [mpk, mqk] = [m[p][k], m[q][k]];
					m[p][k] = c * mpk - s * mqk;
					m[q][k] = s * mpk + c * mqk;
				}
				for (let k = 0; k < n; k++) {
					const [vkp, vkq] = [v[k][p], v[k][q]];
					v[k][p] = c * vkp - s * vkq;
					v[k][q] = s * vkp + c * vkq;
				}
			}
		}
	}
	return { values: m.map((r, i) => Math.max(r[i], 1e-20)), vectors: v };
}

export interface CmaOptions {
	x0: number[];
	sigma: number;
	lambda: number;
	generations: number;
	rand: () => number;
	/** Scores a whole generation at once, so it can be fanned out. */
	evaluate: (xs: number[][]) => Promise<number[]>;
	/** Called after every generation with the best so far. */
	onGeneration?: (g: number, best: { x: number[]; f: number }, sigma: number) => void;
	/** Stop once the step size has shrunk below this. */
	tolSigma?: number;
	/** Stop once the best has gained less than this share of itself over that many generations. */
	stall?: { generations: number; gain: number };
}

export async function cmaes(o: CmaOptions): Promise<{ x: number[]; f: number; evaluations: number }> {
	const n = o.x0.length;
	const lambda = o.lambda;
	const mu = Math.floor(lambda / 2);
	const raw = Array.from({ length: mu }, (_, i) => Math.log(mu + 0.5) - Math.log(i + 1));
	const sw = raw.reduce((a, b) => a + b, 0);
	const w = raw.map((x) => x / sw);
	const mueff = 1 / w.reduce((a, b) => a + b * b, 0);
	const cc = (4 + mueff / n) / (n + 4 + (2 * mueff) / n);
	const cs = (mueff + 2) / (n + mueff + 5);
	const c1 = 2 / ((n + 1.3) ** 2 + mueff);
	const cmu = Math.min(1 - c1, (2 * (mueff - 2 + 1 / mueff)) / ((n + 2) ** 2 + mueff));
	const damps = 1 + 2 * Math.max(0, Math.sqrt((mueff - 1) / (n + 1)) - 1) + cs;
	const chiN = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));

	let mean = [...o.x0];
	let sigma = o.sigma;
	let C: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
	let pc = new Array(n).fill(0);
	let ps = new Array(n).fill(0);
	const clamp = (x: number[]) => x.map((v) => Math.min(1, Math.max(0, v)));
	const outside = (x: number[]) => x.reduce((s, v) => s + (v - Math.min(1, Math.max(0, v))) ** 2, 0);
	// the start counts too: a search never hands back less than it was given
	const trace: number[] = [];
	let best = { x: clamp(o.x0), f: (await o.evaluate([clamp(o.x0)]))[0] };
	let evaluations = 1;

	let spare: number | null = null;
	const gauss = () => {
		if (spare !== null) {
			const s = spare;
			spare = null;
			return s;
		}
		const [u, v] = [o.rand() || 1e-12, o.rand()];
		const r = Math.sqrt(-2 * Math.log(u));
		spare = r * Math.sin(2 * Math.PI * v);
		return r * Math.cos(2 * Math.PI * v);
	};

	for (let g = 0; g < o.generations; g++) {
		const { values, vectors: B } = eigen(C);
		const D = values.map(Math.sqrt);
		const ys: number[][] = [];
		const xs: number[][] = [];
		for (let k = 0; k < lambda; k++) {
			const z = Array.from({ length: n }, gauss);
			const y = Array.from({ length: n }, (_, i) => B[i].reduce((s, b, j) => s + b * D[j] * z[j], 0));
			ys.push(y);
			xs.push(mean.map((m, i) => m + sigma * y[i]));
		}
		const fs = await o.evaluate(xs.map(clamp));
		evaluations += lambda;
		const f = fs.map((v, k) => v + 10 * outside(xs[k]));
		const order = f.map((_, k) => k).sort((a, b) => f[a] - f[b]);
		// the best is a point of the cube, by its own score: the distance from the cube only steers
		fs.forEach((v, k) => {
			if (v < best.f) best = { x: clamp(xs[k]), f: v };
		});

		const yw = new Array(n).fill(0);
		for (let k = 0; k < mu; k++) for (let i = 0; i < n; i++) yw[i] += w[k] * ys[order[k]][i];
		mean = mean.map((m, i) => m + sigma * yw[i]);

		// C^{-1/2} · yw = B · D⁻¹ · Bᵀ · yw
		const bt = Array.from({ length: n }, (_, j) => B.reduce((s, row, i) => s + row[j] * yw[i], 0));
		const inv = Array.from({ length: n }, (_, i) => B[i].reduce((s, b, j) => s + (b * bt[j]) / D[j], 0));
		ps = ps.map((p, i) => (1 - cs) * p + Math.sqrt(cs * (2 - cs) * mueff) * inv[i]);
		const psNorm = Math.hypot(...ps);
		const hsig = psNorm / Math.sqrt(1 - (1 - cs) ** (2 * (g + 1))) / chiN < 1.4 + 2 / (n + 1) ? 1 : 0;
		pc = pc.map((p, i) => (1 - cc) * p + hsig * Math.sqrt(cc * (2 - cc) * mueff) * yw[i]);
		const old = C;
		C = old.map((row, i) =>
			row.map((c, j) => {
				let rank = 0;
				for (let k = 0; k < mu; k++) rank += w[k] * ys[order[k]][i] * ys[order[k]][j];
				return (1 - c1 - cmu) * c + c1 * (pc[i] * pc[j] + (1 - hsig) * cc * (2 - cc) * c) + cmu * rank;
			})
		);
		sigma *= Math.exp((cs / damps) * (psNorm / chiN - 1));
		o.onGeneration?.(g, best, sigma);
		if (o.tolSigma && sigma < o.tolSigma) break;
		trace.push(best.f);
		if (o.stall && trace.length > o.stall.generations) {
			const before = trace[trace.length - 1 - o.stall.generations];
			if (before - best.f < o.stall.gain * Math.abs(before)) break;
		}
	}
	return { ...best, evaluations };
}
