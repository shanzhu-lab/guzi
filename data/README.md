# Data

## Cut from the data repositories

These files are not committed. `flake.lock` pins the commit of each data repository, the package
`data` of the flake cuts their builds with `../scripts/data.ts`, and the dev shell copies the
result here. Do not edit them: a dataset is corrected in its own repository. A cut only selects
and reshapes, and each file it changes says so in its `notice`, after the notice of the build.

- **`characters.json`** and **`signifika.json`** are the build of
  [chars-guder](https://github.com/shanzhu-lab/chars-guder) from Andreas Guder's (顾安达) blog, unchanged.
  Its JSON Schema describes every field, and its `docs/SCHEMA.md` how the components are placed in
  the glyph and among the strokes.
  - All character content is Guder's scholarly work. Frequency ranks follow Da Jun
    (2005), a 193-million-character corpus of Mainland texts.
  - Guder publishes his blog posts under **CC BY-SA 4.0**, "unless otherwise stated on the respective page", as the blog says at the foot of the page of the Etymographien and on its front page.
    `characters.json` and `signifika.json` are adaptations of them, his slips set right and the review's readings added, and so under CC BY-SA 4.0 as well, not under whatever covers the rest of Guzi.
    `/about` credits him, links the license and says what was changed.
  - The app resolves a component that is no listed character through `signifika.json`:
    to the listed form of its Signifikum where there is one (亻 → 人), else to a node of
    its own (艹, 宀, 纟). Any other glyph a component or the prose names that is neither
    (隹, 廾) becomes a node of its own as well, drawn with a dashed rim in the graph.
  - `/dev/strokes` (in `npm run dev` only) draws the glyphs with each component's
    strokes in a colour of its own and flags a component without strokes:
    `?z=69,41`, `?from=1&to=300&compact`, `&flagged`, and `&long` for the traditional
    glyphs instead.
  - 62 cross-references point to gap ranks or to characters beyond the list (Guder
    cites rarer characters up to Nr.8775). The app renders them as non-clickable.
- **`characters.d.ts`** and **`signifika.d.ts`** are the types of the two files, made from the
  JSON Schema in the build. `src/lib/data.ts` builds on them.
- **`strokes.json`** holds the stroke outlines view Z draws, one hashed build asset so
  that the app has them offline. It is cut from the build of
  [chars-makemeahanzi](https://github.com/shanzhu-lab/chars-makemeahanzi), at the commit
  chars-guder pins, as the stroke indices of `characters.json` count in that build. It keeps
  the glyphs `characters.json` names and leaves out the medians.
  - They are the stroke outlines of Arphic's fonts [AR PL KaitiM GB](https://packages.debian.org/sid/fonts-arphic-gkai00mp) and [AR PL UKai](https://packages.debian.org/sid/fonts-arphic-ukai), by way of [Make Me a Hanzi](https://github.com/skishore/makemeahanzi), changed, and so under the [**Arphic Public License**](../static/licenses/ARPHICPL.TXT), not under whatever covers the rest of Guzi: the file opens with the notice the license asks for, and the license goes with them, verbatim, as `../static/licenses/ARPHICPL.TXT`, linked from `/about`.
    The flake checks that it is the text the build carries.
  - The license asks for the day of a change. `STROKES_CHANGED` in `../scripts/data.ts` is the day
    the cut last changed, and moves when the cut does.
- **`hsk.json`** gives each of the 3088 recognition characters (认读字) of the official HSK 3.0
  syllabus its level: 1–6, and 7 for the band 7–9, which the syllabus does not split. It is cut
  from the build of [chars-hsk](https://github.com/shanzhu-lab/chars-hsk), under MIT OR Apache-2.0,
  which has the writing levels as well.
  Cumulative counts 246 / 371 / 655 / 1096 / 1527 / 1940 / 3088. The app matches it
  to the simplified headwords: 2315 of the 2420 entries are on the list; 773 HSK
  characters, most of them from band 7–9, are not in Guder's list.
- **`handedict.json`** and **`handedict-zeichen.json`** are HanDeDict, the Chinese-German dictionary
  its contributors write together, for views D and Z. They are cut from the build of
  [dict-handedict](https://github.com/shanzhu-lab/dict-handedict), which keeps the entries of a
  single glyph and of the words [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer has a
  frequency for, and sorts them by it, the most frequent first.
  - HanDeDict is under CC BY-SA 3.0 and wordfreq's data under CC BY-SA 4.0, so the build is under
    **CC BY-SA 4.0**, the later version that 3.0 allows for an adaptation, and so are both files,
    not under whatever covers the rest of Guzi. Each opens with the credits of the build, which
    name HanDeDict's contributors and wordfreq's sources, and with what Guzi changed.
    `../scripts/data.ts` stops where the build is under another license.
  - wordfreq's README forbids cutting its data loose from its credits. Guzi passes the frequencies
    on only inside these files, one to an entry and under their credits, not as a list of their own.
    `/about` names wordfreq and its sources, shows the notice of the build, and offers
    `handedict.json` for download, and view D's footer names wordfreq.
  - `handedict.json` holds every entry as `[simplified, pinyin, senses, id, zipf, traditional]`:
    the pinyin with tone numbers as HanDeDict writes it, the senses split at their slashes, the ID,
    which view D links to HanDeDict's page for editing it (`/de/edit/existing/j88kG6F`), the Zipf
    frequency (the base-10 logarithm of the word's count per billion words, 6.44 for 中国), 0 for the
    single glyphs wordfreq has none for, and the traditional glyphs only where they differ. The
    order is that of the build, and view D keeps it among equally good hits. The app fetches
    the file once its launch is idle and the service worker keeps it, so view D works offline.
  - `handedict-zeichen.json` holds, by rank, what view Z shows of each listed
    character: `words`, the 10 most frequent words that have the headword in
    either glyph (simplified or traditional, so 后 has the words of 後), entries
    as in `handedict.json`, each written alike listed once, and `count`, all of them.

- **`credits/`** has the notice of each build in `notices/` and the text of every license in
  `licenses/`, by its SPDX identifier. `/about` shows them (`src/lib/credits.ts`).

## Guzi's own

- **`historical.json`** and **`../static/historical/`** — excavated historical
  forms (oracle bones, bronzes, Chu and Qin slips, small seal, clerical) of every
  headword and traditional form, drawn by the Ancient Chinese Characters project
  on Wikimedia Commons and fetched by `../scripts/historical.py --contact …`.
  `forms` maps a glyph to its eras (Shang to Han), each with one form of each
  script in the order to show them: the Commons file, the script, its licence
  (the artist too where the licence asks for attribution), `undated` where
  Commons gives no period, and `book` (`shuowen`) for the small seal, which is
  copied from the Shuowen of about 100 CE, not excavated, and stands with the
  Qin, the era of its script. Era and script come from the file's category on Commons, as the file
  names are not reliable. `same` names the long form's file that draws the same form, from
  another tracing (体-seal.svg, 體-seal.svg: `SAME` in the script, each checked by eye), and view
  Z shows the short form's row with neither that nor a file of the long form's. The forms of 后 and of 後 stay apart, as they are
  different characters. The SVGs are committed, so the build needs no network.
  The service worker does not precache them, as their 3,500 requests made its
  install too long to finish on iOS, but keeps each once view Z has fetched it.
  They are minified by `../scripts/svgmin.ts` (SVGO, coordinates to two
  decimals, no visible change), all but the four whose licence asks that changes
  be marked. The same script brings their colours down to black and one grey,
  the grey of view Z's faded strokes, for the strokes drawn in grey.
  The category listings are cached in `source/commons-historical.json`, which is
  **not committed**. Left out are the Liushutong 六書通 (`-bigseal`, a
  17th-century compilation), the Guwen Sishengyun, and the copied 古文 and 籀文 of
  the Shuowen.
