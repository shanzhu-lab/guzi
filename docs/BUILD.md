# How Guzi is built

Guzi is a SvelteKit app without a server (`adapter-static`, SSR off).
`data/characters.json` is a static asset, fetched once at startup.
The indices, the search and the graph are computed in the browser, by the modules of `src/lib/`.

## The datasets

The data repositories are inputs of `flake.nix`, and `flake.lock` pins the commit of each.
`chars-makemeahanzi` follows the input of `chars-guder`, as the stroke indices of `characters.json` count in that build.

The flake's package `data` cuts the builds to what Guzi loads, with `scripts/data.ts`.
It rejects a build of another schema, a dictionary under another license than Guzi states,
and stroke outlines whose license text is not the one in `static/licenses/`.
The dev shell copies the result into `data/`, where git ignores it, and overwrites any edit made there.
A dataset is corrected in its own repository.

```sh
nix flake update chars-guder                              # take the newest build
nix develop --override-input chars-guder ../chars-guder   # try a local checkout
nix build .#data                                          # the cut alone, in result/
```

## The credits

`/about` names every dataset and every package that ships in the app, each with its license.
The notices and license texts of the builds are in `data/credits/`, and those no build carries in `notices/`.
`src/lib/credits.ts` lists the datasets.
`vite.config.ts` lists the packages, and `scripts/software.ts` fails the build where the list is not what is bundled.

## The historical forms

`data/historical.json` and the drawings in `static/historical/` are committed.
`scripts/historical.py` fetches them from Wikimedia Commons, and `scripts/svgmin.ts` minifies them:

```sh
uv run scripts/historical.py --contact you@example.org
node scripts/svgmin.ts
```

`data/historical.json` is written on one line.
`.gitattributes` has git indent it for a diff, with [jq](https://jqlang.org), once your git configuration defines how:

```sh
git config diff.json.textconv "jq ."
git config diff.json.cachetextconv true
```

## The other scripts

- `scripts/icons.py` draws the icons in `static/icons/`.
- `scripts/layout/` tunes the layout of the graphs, as its [README](../scripts/layout/README.md) describes.

The Python scripts run through [uv](https://docs.astral.sh/uv/) and need nothing beyond the standard library.
The TypeScript ones run in Node as they are.

## The checks

`prek.toml` lists the hooks: Prettier, ESLint, svelte-check, the types of the scripts, ruff and ty.
Each runs at the version `package-lock.json` or `uv.lock` pins.
CI runs them over every file on every push, and the site is deployed only once they pass.
