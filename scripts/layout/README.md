# Layout harness

Headless evaluation and parameter search for the force layout of `src/lib/graph.ts`, as planned in
`PLAN_GRAPH_OPTIMIZATION.md`. Plain TypeScript run in Node: `graph.ts` and `data.ts` have no DOM
dependency, and d3-force draws its jiggle from a seeded generator, so every run is reproducible.

Run everything from the root of the repository. Build first, and again after any change to the
harness or to `graph.ts`:

```sh
sh scripts/layout/build.sh
```

Everything a run produces lands in `scripts/layout/out/`, which is not committed. The scores of
every stage are kept besides in `scripts/layout/results/`, which is: the report of a screening, the
table of the variants after each of them, the best of every generation, the restarts of a
refinement, the hold-out. Small text only, the records behind them stay in `out/`. A run cut short
goes on where it stopped: a screening after its last batch, `variants` and `refine` after the last
variant or restart they finished, and the best of an unfinished one lies in
`out/presets/<name>.partial.json`. The scripts are type-checked apart from the app, with
`npm run check:layout`.

## Order of a full run

```sh
node scripts/layout/out/run.mjs corpus      # draw the corpora and the panel, once
node scripts/layout/out/run.mjs baseline    # score DEFAULT: crossings and moves are scored against it

node scripts/layout/out/search.mjs screen   --view Z                  # ~2000 presets, rank correlations, frozen parameters
node scripts/layout/out/search.mjs variants --view Z                  # the structural variants, then clearance on the best
node scripts/layout/out/search.mjs refine   --view Z --variant <best> # CMA-ES, three restarts → out/presets/
node scripts/layout/out/search.mjs holdout  --view Z --presets Z-<best>-r1,Z-<best>-r2,Z-<best>-r3
node scripts/layout/out/sheet.mjs --view Z --presets DEFAULT,Z-<best>-r1,Z-<best>-r2 --box phone

# `refine` goes coarse, then fine: every restart searches on half the graphs until the best gains
# less than 0.5 % in 15 generations (`--stall`), then on all of them from there, with a small step.
# The first restart goes on from the preset `variants` left, the others from the screening.
# <best> is a name as `variants` prints it, `+clearance` and all. `variants` and `refine` hold still
# what the screening found to move nothing (|ρ| and η < 0.1, see out/screen-Z-params.txt): read
# that list before going on, `--no-freeze` searches them all.

# G the same way, with fewer graphs per preset, starting from the Z optimum
node scripts/layout/out/search.mjs screen   --view G --n 600 --items 100
node scripts/layout/out/search.mjs variants --view G --items 100
node scripts/layout/out/search.mjs refine   --view G --variant <best> --start Z-<best>-r1 --generations 60
node scripts/layout/out/search.mjs holdout  --view G --presets …
```

A single preset on any set: `run.mjs score <preset> --view Z|G --set search|holdout|all|panel
--boxes five|nine|search`, and `--serial` for timings to hold against the runtime budget (one
thread, nothing else running: under the load of the workers a 99th percentile is several times
what it is alone). A preset is `DEFAULT` or a file of `out/presets/`, named without `.json`.

## What stays fixed

The corpora are drawn once, with fixed seeds, and kept in `out/corpus.json`: every preset is scored
on the same graphs. The search sample of Z is 400 characters, every other graph with a ladder and
70 without one per size class. It is richer in ladders and hubs than the characters are, which is
what J wants. The share of small graphs with an edge over a node is a statement about all
characters, so every item carries the weight that undoes the sampling. Both Z sets are shuffled:
`--items N` takes the first N, a sample again. The G hold-out leaves out every trail that visits
the five characters of a search trail.

`corpus.json` remembers the data it was drawn from, `baseline.json` the corpora, `graph.ts`,
`data.ts` and DEFAULT. A run that finds them changed stops and says what to run again.

The objective is a pure function of preset and graphs. Nothing timed enters it: the cost of a
layout step is reckoned from ticks, nodes and edges (`work` in `evaluate.ts`, fitted to timings on
one thread), and held against what DEFAULT costs on the same graphs, as are the moves and the rest.
The scorecard shows timings next to it, and the budget in real milliseconds is held against the
finalists, with `--serial`.

## Files

- `metrics.ts`: the measures of step 3, each a pure function of a laid-out `Graph`.
- `evaluate.ts`: one preset on one graph in one box, and the scorecard and objective over a corpus.
- `corpus.ts`: the Z and G corpora, the boxes, and the fixed panel of the contact sheet.
- `space.ts`: the search space, a point of the unit cube to a `LayoutParams`, with the order of
  the tiers built in.
- `cmaes.ts`: the evolution strategy of the refinement.
- `pool.ts`: evaluation fanned out over `worker_threads`.
- `run.ts`, `search.ts`, `sheet.ts`: the entry points.
