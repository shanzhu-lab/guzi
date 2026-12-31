/**
 * Evaluation fanned out over `worker_threads`. Every entry point is its own worker: `main` runs
 * the given function on the main thread, and serves evaluations on the others.
 */
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import type { LayoutParams } from '../../src/lib/graph.ts';
import type { Item } from './corpus.ts';
import { evaluate, type Rec } from './evaluate.ts';
import { loadGuzi } from './load.ts';
import type { Box } from './metrics.ts';

interface Task {
	id: number;
	params: LayoutParams;
	items: Item[];
	boxes: Box[];
}

export function main(entry: () => Promise<void>) {
	if (isMainThread) {
		entry().then(
			() => process.exit(0),
			(e) => {
				console.error(e);
				process.exit(1);
			}
		);
		return;
	}
	const guzi = loadGuzi();
	parentPort!.on('message', ({ id, params, items, boxes }: Task) => {
		const recs: Rec[] = [];
		for (const box of boxes) for (const item of items) recs.push(evaluate(guzi, params, item, box));
		parentPort!.postMessage({ id, recs });
	});
}

export class Pool {
	private workers: Worker[] = [];
	private idle: Worker[] = [];
	private queue: { task: Omit<Task, 'id'>; done: (r: Rec[]) => void; fail: (e: unknown) => void }[] = [];
	private pending = new Map<number, { done: (r: Rec[]) => void; fail: (e: unknown) => void }>();
	private next = 0;

	constructor(n = availableParallelism()) {
		const file = fileURLToPath(import.meta.url);
		for (let i = 0; i < n; i++) {
			const w = new Worker(file);
			w.on('message', ({ id, recs }: { id: number; recs: Rec[] }) => {
				this.pending.get(id)!.done(recs);
				this.pending.delete(id);
				this.idle.push(w);
				this.pump();
			});
			w.on('error', (e: unknown) => {
				for (const p of this.pending.values()) p.fail(e);
			});
			this.workers.push(w);
			this.idle.push(w);
		}
	}

	private pump() {
		while (this.idle.length && this.queue.length) {
			const w = this.idle.pop()!;
			const { task, done, fail } = this.queue.shift()!;
			const id = this.next++;
			this.pending.set(id, { done, fail });
			w.postMessage({ id, ...task });
		}
	}

	private run(task: Omit<Task, 'id'>): Promise<Rec[]> {
		return new Promise((done, fail) => {
			this.queue.push({ task, done, fail });
			this.pump();
		});
	}

	/** One preset over the items, in chunks — the heavy items spread out, so no worker is left with all of them. */
	async evaluate(params: LayoutParams, items: Item[], boxes: Box[], chunks = this.workers.length * 2): Promise<Rec[]> {
		const parts: Item[][] = Array.from({ length: Math.min(chunks, items.length) }, () => []);
		items.forEach((it, i) => parts[i % parts.length].push(it));
		const out = await Promise.all(parts.flatMap((p) => boxes.map((b) => this.run({ params, items: p, boxes: [b] }))));
		return out.flat();
	}

	close() {
		for (const w of this.workers) w.terminate();
	}
}
