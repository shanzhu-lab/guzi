# guzi

[![Deploy](https://github.com/shanzhu-lab/guzi/actions/workflows/deploy.yml/badge.svg)](https://github.com/shanzhu-lab/guzi/actions/workflows/deploy.yml)

Guzi is a German-language explorer of the 2,420 most frequent Chinese characters and where they come from. It links every character to the ones it is built from and the ones that refer to it, and draws them as a network to wander through. It is for German-speaking learners of Chinese, and shows the work of Andreas Guder (顾安达), who publishes his [_2000+ Schriftzeichen-Etymographien_](https://blogs.fu-berlin.de/andreasguder-hanzi/2000-schriftzeichen-etymographien/) under [CC-BY-SA-4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Contents

- **Zeichen**: all characters by frequency, searched by glyph, pinyin, German meaning or rank.
- **Eintrag**: a character's readings, Guder's explanation with every reference linked, its strokes colored by component, its excavated forms, its neighborhood and its most frequent words.
- **Graph**: the network of characters, components and cross-references, which grows by a click on a character or by a word typed into the search.
- **Export**: the characters open in the graph, typeset on one sheet and saved as a PNG.
- **Wörterbuch**: the Chinese-German dictionary HanDeDict, searched by glyph, pinyin or German, with the most frequent words first.

## Usage

Guzi runs in the browser at [shanzhu.de/guzi](https://shanzhu.de/guzi). It can be installed from there as an app, which keeps the characters, the graph and the dictionary offline.

It shows these datasets, and `flake.lock` names the commit of each:

| Dataset                                                                 | Cut to                                               |
| ----------------------------------------------------------------------- | ---------------------------------------------------- |
| [chars-guder](https://github.com/shanzhu-lab/chars-guder)               | `data/characters.json`, `data/signifika.json`        |
| [chars-makemeahanzi](https://github.com/shanzhu-lab/chars-makemeahanzi) | `data/strokes.json`                                  |
| [chars-hsk](https://github.com/shanzhu-lab/chars-hsk)                   | `data/hsk.json`                                      |
| [dict-handedict](https://github.com/shanzhu-lab/dict-handedict)         | `data/handedict.json`, `data/handedict-zeichen.json` |

The excavated forms are drawings of the [Ancient Chinese Characters project](https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project) on Wikimedia Commons, kept in `static/historical/`. [`data/README.md`](data/README.md) describes every file.

## Development

With [Nix](https://nixos.org) and flakes enabled:

```sh
nix develop                   # the dev shell with the datasets, or `direnv allow` once
npm install                   # the libraries
npm run dev                   # the dev server
npm run check                 # the types
npm run format                # format every file
npm run build                 # the static site, in build/
uv run prek install           # run the hooks before every commit
uv run prek run --all-files   # run them by hand
```

[`docs/BUILD.md`](docs/BUILD.md) says how the datasets are taken and what the scripts do, and [`docs/DEPLOY.md`](docs/DEPLOY.md) how the site is deployed.

## License

The code is under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option. The data keeps the license of its source and is not under the license of the code: Guder's texts and the dictionary are under [CC-BY-SA-4.0](https://creativecommons.org/licenses/by-sa/4.0/), the stroke outlines under the [Arphic Public License](static/licenses/ARPHICPL.TXT), and `data/historical.json` names the license of each drawing. [`shanzhu.de/guzi/about`](https://shanzhu.de/guzi/about) lists every source and every package with its license.
