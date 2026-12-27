# Translating astraJLPT

A single correction is welcome. Find the message in [en.json](en.json), edit the same key in your language file and open a pull request or send the maintainer the JSON file. Include the page and action that led you to the wording. You can also help with the short README for your language in the project root.

| Language | File |
| --- | --- |
| Arabic (Modern Standard) | [ar.json](ar.json) |
| Indonesian | [id.json](id.json) |
| Japanese | [ja.json](ja.json) |
| Vietnamese | [vi.json](vi.json) |
| Simplified Chinese (Mainland China) | [zh-Hans.json](zh-Hans.json) |
| Traditional Chinese (Taiwan) | [zh-Hant.json](zh-Hant.json) |

The [review guide](REVIEW.md) suggests small groups of related messages and explains what the controls do. For the [root README](../../README.md), translate everything through the summary except the [paragraph for developers and auditors](../../README.md#developers-and-auditors). Include the short note about reading editorial records and the two links back to the English README, as in [the Arabic edition](../../README_ar.md).

## Working with the JSON

1. Use the **keys in `en.json`** as the translation template. For a new language, copy the keys you can translate into a UTF-8 JSON object. For an existing language, leave other contributors’ entries in place. An omitted key is fine in a partial translation. Avoid blank values, duplicate keys and comments.
   In `catalog.collectionNote`, place `{readme}` where the link belongs. Translate its visible text in `catalog.readme`. The website supplies the URL.
   If the first-try label is long in your language, you can also supply `reader.firstTryShort` with the same `{correct}` and `{total}` placeholders as `reader.firstTry`. The banner uses it only when the full line does not fit. Keep both numbers together.
2. Keep each placeholder exactly as written, including its braces and number of occurrences. Move it to suit your language. In `Q{first}–{last}`, both numbers come from the paper. Separate `One` and `Other` keys can have identical translations.
3. In export prompts and help, keep `{unit_name}` for the paper title. In `Prompt → { … }` and `{ … } → Prompt`, keep the arrow and the order of the two parts. Use `\n` for a line break and `\"` for a quotation mark inside a string.
4. Preserve astraJLPT, level identifiers, palette names, shortcuts, numbers, paths and Japanese exam text. In `paperNote.N4_2006`, both choices read `来年`. Keep those exact characters in every language.
   In Arabic, keep the paired direction markers `\u2066` and `\u2069` around ranges and scores. They keep the first number on the left. Move the pair with the numbers. The prompt previews always show the copying order from left to right.
5. Keep buttons short. Use the same name in a button, its help and its confirmation. Say what the action changes and which data it affects. Read screen-reader announcements aloud with real values.

## What to translate

| Keys | Where they appear |
| --- | --- |
| `language.*` | Selector label, loading and retry. |
| `catalog.*`, `coverage.*`, `paper.*` | Level selection, paper titles, document links, rubi hints and missing-question lists. |
| `listen.*`, `pdf.*` | Listening controls, booklet links and the PDF viewer. |
| `study.*` | Headings and choice labels in explanations. Keep the original notes and quotations in their source languages. |
| `paperNote.*` | Learner notices for individual papers. Preserve the distinction between missing scored questions and missing examples. |
| `browser.*`, `settings.*`, `theme.*` | Saving, controls and appearance. The developer switch also reveals older papers. |
| `grade.*`, `practice.*`, `export.*` | Answering, timers, grading and LLM export. Translate the prompt and the first-try notice. Keep machine-readable export field names unchanged. |
| `reader.*`, `redirect.*` | Navigation, accessibility, status announcements and moved links. This includes the links that take learners to review pages. |
| `caseReview.*` | Case filters, authority, comparison labels, decision history and counts. Keep the distinction between approval to implement and approval of a specific decision. |

The level-card artwork keeps the Japanese name `hanafuda` in every language. Translate the action on the card, such as `Choose {level}`.

The labels `rubi` and `%rubi` stay fixed. Translate the three explanations (`catalog.rubiHint`, `catalog.restoredHint`, `catalog.kanjiHint`). In `catalog.restored`, `reader.noRubi` and `reader.tabTitleNoRubi`, translate the surrounding words and keep `rubi` literal. Use the natural term for furigana in instructions.

## For maintainers

Each English message has one home. [en.json](en.json) defines which keys a translation may contain. [internal/english-only.json](internal/english-only.json) keeps the historical English labels, coverage notices and developer explanation. The live review controls use `caseReview.*` in the shared dictionaries. The [review builder](../../pdf-render/web-tools/review_ui.py) reads its two coverage notes from that file. Leave source quotations, editorial evidence and raw records in their original languages.

English is built into the website. A first visit makes no dictionary request. Selecting another language loads its JSON and updates the interface in place. A saved selection starts loading in the page head on later visits. Files use content hashes for normal browser caching. Missing messages use English. A failed request leaves the current language active and offers a retry. Turning off saving uses the same confirmation as forgetting saved data.

### Accepting a correction

1. Keep incoming files outside the published `astraJLPT/` directory. Run `python -B pdf-render/web-tools/locale_review.py vi incoming/vi.json` from the project root, substituting the language code and path. This read-only check compares each proposed value with both English and your current copy. Review removals carefully. An older file can omit recently added keys.
2. Apply only the accepted edits to the local dictionary. Preserve reviewed wording. Test warnings and controls against the behavior described in the [review guide](REVIEW.md). For a new language, add its code and native name to [internal/languages.json](internal/languages.json) when ready to publish. Use that code for the file name, such as `vi.json`. For a right-to-left interface, add `"dir": "rtl"` to its registry entry. Check the colored phrases in `practice.allowPreview` and `export.scopeHelp` against `coloredWords` in [locale.js](../../pdf-render/web-src/locale.js).
3. Run the commands below once per batch. The release command validates translations, rebuilds cached asset references and updates the package inventory. It expects the generated pages and bundles to match their previous records before rebuilding. Use `--write` only for website development outside this translation workflow.
4. Review the diff and include generated files and package records in your local commit. If you applied a contribution manually, credit the contributor and close the PR with a note identifying the accepted changes. The maintainer can combine several corrections into one publication. The existing Pages workflow handles publication when those changes reach `main`.

```sh
python -B pdf-render/tests/test_locale.py
python -B pdf-render/web-tools/locale_assets.py --release
node pdf-render/web-tools/test_locale.cjs
python -B verify.py
```

The browser test uses Playwright and local website files. Run `python -B pdf-render/web-tools/locale_assets.py` without flags for a read-only check of the generated website. For manual testing, serve the site over HTTP with `python -m http.server 8000 --bind 127.0.0.1 --directory astraJLPT` and open [the local website](http://127.0.0.1:8000/).

## Per-paper accessibility work

The shared templates cover recurring labels such as “Table,” “Decision diagram” and “Printed spelling choice {question}-{option}.” Individual figures also have descriptions in an image’s `alt` attribute or in the `aria-label` of an element with `role="img"`. For the current release, the following readers contain figure-specific English or mixed-language labels beyond the shared templates. Open the corresponding file under [papers](../papers/) and match the figure to its question or passage.

| Paper ID prefix | Years | Examples to review |
|---|---|---|
| `N1_` | 1991, 1992, 1993, 1996, 1997, 1998, 1999 | Robot and block diagram, sleep and household charts, word-group diagrams, glossary illustrations and population maps. |
| `N2_` | 1992, 1993, 1996, 1997, 1998, 1999 | Sleep and household charts, clock faces, maps, purchases by age and diagrams used as answer choices. |
| `N3_` | 2007 | Four clock arrangements around a bed. |
| `N4_` | 1990, 1991, 2007, 2008 | Picture choices with mixed Japanese and English labels, train routes and the bakery illustration. |

Preserve the distinctions a sighted reader can see and leave the answer for the learner to work out. Some existing labels are asset identifiers such as `family-1`, or structured data such as `outer` and `inner` around Japanese words. Flag those for a useful description checked against the figure. Record the paper ID and the question, passage or option alongside the proposed wording so it can be matched to the right image. Several papers repeat an image, so check its use in each question.
