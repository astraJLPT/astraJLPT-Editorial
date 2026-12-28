**English** · [日本語](README_ja.md) · [Bahasa Indonesia](README_id.md) · [Tiếng Việt](README_vi.md) · [简体中文](README_zh_Hans.md) · [繁體中文](README_zh_Hant.md) · [العربية](README_ar.md) · [pls help with translation work](astraJLPT/locale/README.md)

# astraJLPT-Editorial

if you're new here, check out the website.

**Website:** https://astrajlpt.github.io/astraJLPT-Editorial/

**[Download the offline ZIPs](https://github.com/astraJLPT/astraJLPT-Editorial/releases/latest)** for local practice or self-hosting. Extract all four parts into one folder. [Setup instructions](offline/README.md)

![astraJLPT level selection and reader settings](additional-assets/readme/site-overview.webp)

this repo gives you JLPT written components in HTML, PDF and JSON. You can practice in your browser which saves your progress, download efficient and nicely typeset PDF, or give the JSON to your LLM agent to ask anything or do whatever you want.

Choose **Listening** on an N1–N3 level page, or use **Listening →** at the top or bottom of a matching written paper. The link pauses a running written timer. Resume it when you return. On a completed paper, review time resumes automatically unless you paused it yourself. Listening opens on its own page and uses the recording timeline. Use **問1–問5** to move between sections. Play a question, turn on **Continuous** for the rest of the recording, or open **Transcript** to replay a line.

Listening answers, playback position and reading position are saved separately from written practice. **Listening score** shows the number correct. In exam mode, use **Grade now** to see the results. The [listening review](pdf-render/web-src/listening-review.md) explains the one ungraded item and the corrected keys.

The six sessions without a matching written paper appear under **Listening only**. On the live site, audio streams on demand from [JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook) and requires an internet connection. If your browser rejects the stream, the player downloads the full recording for a second attempt. If playback still fails, use **Open audio** and jump to the time shown beside the link.

Choose **Show explanation** under a reviewed question to see the reasoning for every choice. Expand **Dictionary entries** for the contextual senses. To hide these controls, choose **Settings → Behavior → Explanations → Hide**. In exam mode, explanations appear after **Grade now**. [Coverage and editing instructions](pdf-render/web-tools/explanations.md) describe how to check which papers are ready.

## I want to print the PDFs

Download the written papers [with rubi](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs) or [without rubi](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs-norubi).

The 95 N1–N3 listening booklets are available [with rubi](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/listening-pdfs) and [without rubi](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/listening-pdfs-norubi). Choose **Listening PDF ↗** on the level page, or **PDF ↗** in a listening paper. The link follows your rubi setting. The last page contains the answer key. Leave that page out when printing for practice.

July 2025 N1 is available as a PDF only. The other 94 booklets have matching online listening sessions. The [listening scans and reconstruction notes](additional-assets/listening/) describe the source coverage.

rubi is ふりがな.

Alternatively, on the website, clicking the **PDF ↗** link opens the matching PDF edition.

<details>
<summary>Explain pdfs vs Principal PDF</summary>

Written PDFs are typeset from the editorial files using `pdf-render/`. Principal PDFs are the reference scans. Find them in [astraJLPT-Assets](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/principals) or in [the Editorial source archive](additional-assets/principals/). The level pages link to the reference scans in developer mode.

</details>

## I want to ask an LLM about the papers

download **all our practice papers** as 5 JSON files in [AI-ready JSON](ai-ready-json/). Attach them to your LLM and tell it to consult the files whenever you ask any questions related to the JLPT. Each JSON file is under 9 MB and is generated from `editorial-json/`. For most analysis tasks, this is sufficient.

<a name="developers-and-auditors"></a>

if you're a developer or auditing the astraJLPT editorial, clone the repo and ask your AI coding agent. the full question records and evidence are in [editorial-json/](editorial-json/). The PDF generator, schemas, and layout contracts are in [pdf-render/](pdf-render/). For answer explanations (usually sourced from Đề Thi Tiếng Nhật, I just didn't want to strip it out), layout work, editorial audits, or understanding why specific corrections were made, consult `editorial-json/`, Principal Differences, the case register, and the fixlogs as needed.

## summary

The present collection has 204 units covering vocabulary, grammar, and reading: modern N1–N5, older Levels 1–4, official workbooks, and samples. Some units are incomplete; their gaps and provisional choices are recorded.

Mistakes were fixed by the LLM, GPT-6 Astra, at max reasoning effort. That means it compared available evidence and made editorial corrections; it does not mean every mistake was found or every reconstruction is certain. The public review records explain provisional fixes, alternatives, and remaining gaps.

## Repository and developer details

```text
astraJLPT/                    Static practice website and reader code
pdf-render/                   Native generator, full fonts, schemas, and contracts
ai-ready-json/                One shareable written-paper JSON per level for your LLM
editorial-json/               Authoritative editorials, final ruby, public review records
editorial-json/private/       Working audits, source indexes, JSONL fixlogs
additional-assets/principals/ Principal sources for Restored units and the two expanded workbook sets
additional-assets/OfficialDownloads/  Temporary mirror of official written workbook downloads
additional-assets/readme/     README screenshot
rubi-restore/                 Frozen scorer, policy, decisions, and replay inputs
.github/workflows/deploy.yml  Deploys only astraJLPT/
```

Source paths beginning with `src/` refer to MY RAW 43.5GB OF FILES (still growing btw) used to create this. The torrent link is currently not available due to low demand. Feel free to open GitHub issues to request it if you want, telling us why you want it.

Principal PDFs for Base units, the eight official workbook editions, and samples are in [`astraJLPT-Assets/principals/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/principals). Principals for Restored units and the two expanded workbook sets are in `additional-assets/principals/`. This split keeps the website within its 1 GB budget. The website links to both locations. Files hosted on GitHub may load more slowly or require downloading. Review pages identify the repository files. For [December 2026 N3](additional-assets/principals/N3_12_2026/README.md), the principal consists of 25 Hujiang JPEGs. Review citations link directly to the relevant images. Principal filenames describe the source document itself; they can cover several levels or years. Separate workbook PDFs retain their section suffixes.

### Identities and reproducibility

The active schema is `4.1.0`. There is one editorial and one installed final ruby sidecar per unit. The release removes unused import, listening, and inspection metadata while retaining explanations, public review records, private audit history, and frozen ruby research. The workspace's historical audit records were produced under earlier schemas; the adapted guide explains that boundary.

Publication-based IDs replace ten misleading sitting IDs. The versioned [unit alias map](editorial-json/unit_aliases.json) connects historical records to current units. Eight of the ten Workbook units have IDs based on the publication year, such as `N2_workbook_2012`. The two expanded sets, `N1_set_2011_2012` and `N3_set_2011_2012`, are displayed as **Exam 2011/2012 · Workbook**. The warnings identify the extra questions absent from the official downloads. For each of these two levels, the [publication registry](editorial-json/publication_registry.json) records the 2012 workbook as a `contained_set` within the expanded practice set. All ten units are classified as Workbooks. The two expanded sets retain their `practice_set` publication identity because they contain additional questions beyond their respective official workbooks.

Printed PDF content, question IDs, annotation IDs, public case/difference IDs, and browser answer bindings are preserved. Earlier filenames under `papers/` and `reviews/` redirect to the current units, and renamed readers retain their earlier browser storage keys.

Frozen research and audit records retain their original identities and hashes. [Resource bindings](pdf-render/contracts/resource-map.json) resolve packaged historical paths; reference-only evidence is explicitly distinguished from local rendering inputs. Reading a historical handoff does not activate its completed audit queue.

### Offline releases

Run [Release offline site](.github/workflows/offline.yml) manually from Actions on `main`. It verifies the pinned resources, checks links and runs Chrome with off-site requests blocked before publishing the ZIPs and checksums. The build works in a separate folder and leaves the Pages deployment unchanged.

### Preview and validation

The live site loads PDF editions, illustrations, covers and question explanations from [astraJLPT-Assets](https://github.com/astraJLPT/astraJLPT-Assets). The [asset inventory](pdf-render/contracts/hosted-assets.json) pins the Git revision, byte count and SHA-256 for each file. Browser previews need internet access. Standalone reader exports embed the required illustrations and explanations.

For full verification, clone the asset repository beside Editorial or set `ASTRAJLPT_ASSETS` to its checkout path. Without a local copy, the tools fetch missing files individually and verify their hashes before caching them in `pdf-render/work/hosted-assets/`.

```sh
python serve.py
python verify.py
```

Open the localhost URL printed by `serve.py`. “Remember this browser” is enabled by default. Preferences carry across pages. Both rubi settings share the same answers, timer and reading position for each paper. Saves from the retired no-rubi HTML readers stay in their original browser storage records. Explicit opt-out is respected. Browser storage stays local to that browser and origin; it is not account/cloud synchronization. Serve the site from one origin, as GitHub Pages does. Direct `file://` browsing cannot reliably share storage between files.

**Updating a local copy?** If you want the clock to stop during the update, pause your timer first. With "Remember this browser" enabled, close the old reader tabs, update the files, then reopen the same address in the same browser profile. Keep the same hostname and port. For example, `127.0.0.1` and `localhost` have separate saves. Running timers include time away. Your saved answers, bookmarks and custom limits carry over. [Sample timers and upgrade checks](pdf-render/README.md#sample-timing-and-local-upgrades)

`verify.py` checks packaged hashes, the 408 written PDFs and 190 listening PDFs, local and hosted links, and the website size budget. It also rebuilds the five AI-ready downloads in memory and compares their bytes. See [PDF regeneration](pdf-render/README.md), [the editorial data contract](editorial-json/audit-method/record-contract.md), and [ruby replay](rubi-restore/README.md#replaying-the-frozen-release) for the supported maintenance workflows. Generated outputs, environments, caches, and local publishing notes are ignored.

## Project glossary

<details>
<summary>Show terminology and definitions</summary>

**Unit**: An entry in this collection representing an exam, workbook, sample collection, or expanded practice set. Each unit has an ID, such as `N1_07_2026`, `N2_workbook_2012`, `N1_sample_2009`, and `N1_set_2011_2012`. A unit ID identifies our collection entry; it does not by itself authenticate a historical exam sitting. Old Levels 1–4 are kept separate from modern N1–N5.

**UARS** (user-approved reference scans): Personally curated PDF files that I believe preserve real exam scans. Approval **may apply to specific page ranges, not the whole file**. It is my source judgment, not independent authentication by the test's organizers. The [reference-scan registry](editorial-json/user_approved_reference_scans.md) records exact files, hashes, page scopes, and exclusions.

**Base (approved reference scan)**: A unit with UARS evidence. This is an evidence category, not a difficulty level. The approval may cover specific page ranges rather than the whole file; a Base label does not imply that every part is complete or error-free.

**Workbook**: Official practice materials downloaded from the JLPT website. The 2012 and 2018 books contain roughly an exam's worth of questions selected from tests since the 2010 revision; each book is not necessarily one complete historical sitting. The N1 and N3 expanded 2011/2012 sets are also classified as Workbooks because they contain every scored written question from their respective official 2012 workbooks, plus additional questions. See the [official workbook description and downloads](https://www.jlpt.jp/e/samples/sampleindex.html).

**Sample**: Official questions published in 2009 to introduce the revised test's item types during the 2009–2010 reform from the old system. These may contain only a few examples per question type, rather than a full exam. See the [official sample collection](https://www.jlpt.jp/e/samples/sample09.html).

**Restored**: A unit outside the Base, Workbook, and Sample categories. This label does not guarantee that all missing content has been recovered. Its sources are often retyped materials circulated in China or Vietnam, although the category also includes other reconstructions. Such materials frequently contain mistakes. The LLM fixed mistakes using source comparison and Japanese-language reasoning, with uncertain choices recorded for review.

**Principal PDF**: The main reference selected for comparison. Most principals are PDFs. A source-set manifest can identify several PDFs or a series of images. A principal is not necessarily an authenticated original or the uniquely best source and may be supplemented by official workbooks or other evidence.

**Principal Differences**: Recorded differences between our Editorial edition and its principal source. These include supported repairs, intentional editorial choices, and uncertain reconstructions. A difference is not automatically a source error. A UARS principal can also have differences, including cases judged to be genuine mistakes in JLPT print.

**Case register (historically “Unresolved Cases”)**. Each paper has a public `unresolved_cases_<unit>.jsonl` file. It keeps both open and closed cases, their evidence, alternatives and decisions. One editorial choice can affect several case records.

**Open case**. The question remains open to reconsideration. An `unresolved` case has competing alternatives or missing content. A `provisional_fix` is a correction already in use that still warrants review. Both may have a usable practice answer. I can review a choice and ask to keep it open, as I did with [N2 December 2020 Q64](editorial-json/N2/N2_12_2020/unresolved_cases_N2_12_2020.jsonl#L17). We use ③ and welcome discussion of ④.

**Closed case**. The status `resolved` means we have settled a particular question for this practice edition. We may change the content or confirm the current reading. The record stays public, and new evidence can reopen it.

**Decision authority**. Each closed case says who settled it.

- **Owner-decided** means I supplied the judgment, sometimes after consultation. For [N2 July 2022 Q47](editorial-json/N2/N2_07_2022/unresolved_cases_N2_07_2022.jsonl#L40), I adopted 2–4–1–3 after consulting native speakers. The third slot gives answer ①.
- **Owner-approved** means I explicitly accepted a specific recommendation from Codex.
- **Delegated verification** means Codex verified the disputed point under delegated authority. A legible scan, convincing same-item evidence or a demonstrable answer-grid error can settle a question this way. Approving a scan as evidence does not imply I personally reviewed every item on it.
- **Undocumented** means the available record cannot establish who settled the question.

**Owner review and implementation**. “Owner-reviewed, still open” records my reservations. For example, I asked to keep [N2 December 2026 Q23](editorial-json/N2/N2_12_2026/unresolved_cases_N2_12_2026.jsonl#L8) provisional after extending the underline. Batch approval authorizes implementation. Each closure still needs its own justification.

**Confidence** measures the evidence for the reconstruction. A settled practice choice can have low or medium historical confidence. A Principal Difference has its own comparison confidence. See the [record contract](editorial-json/audit-method/record-contract.md#case-status-and-closure-authority) and the [review of earlier closures](editorial-json/audit-method/housekeeping-review.md).

**Uncertainty Index**: Lower = better under this crude heuristic for sorting paper quality. It combines an evidence/provenance category with weighted concerns, including missing content and uncertain fields. A higher score does not simply mean more errors. Neither the number of open cases nor the number of Principal Differences directly determines the index. The [current formula, weights, and sorting rules](editorial-json/uncertainty_index.json) are machine-readable. This is not a probability, an error count, or a prediction of practice difficulty.

**Differences, cases, and the Uncertainty Index**: A difference records what we changed relative to the principal source. A case records what we were uncertain about and how we eventually settled it, if we did. The index helps order papers for practice. For example, in N1 December 2012 Q54, the principal gives answer 2. Codex proposed answer 3 after reviewing the passage. I [approved 3 for practice](editorial-json/N1/N1_12_2012/unresolved_cases_N1_12_2012.jsonl#L22). The case is closed and [the difference remains](editorial-json/N1/N1_12_2012/principal_differences_N1_12_2012.jsonl#L19) because our answer still differs from the principal.

**Editorial PDF**: A high-effort astraJLPT recreation, built from the ground up with LuaLaTeX to follow JLPT fonts, spacing, and formatting. All 408 PDFs in the present regular/no-rubi release are below **1.4 MB each**; the largest is 1,330,164 bytes. That claim is about these Editorial PDFs, not the principal scans or future additions.

**Editorial JSON**: A more machine-friendly version of the content, so it is easy to convert into whatever you want. It preserves question structure, answers, explanations, and meaningful markup. See the [JSON guide](editorial-json/README.md).

**AI-ready JSON**: A simplified version of our Editorial JSON, packaged into [five downloadable files](ai-ready-json/), one per JLPT level, so you can attach them to your LLM. They include the written questions, answer choices, available answer keys, passages, illustrations, and furigana. Answer explanations, detailed layout information, and supporting editorial evidence remain in the full Editorial JSON.

**Editorial Audit**: Reviewing source pages, using OCR or extracted text to navigate them, comparing relevant sources, correcting transcription drops and language mistakes, and recording the evidence behind changes. OCR output and successful validation alone do not establish that an original page was read correctly.

**fixlog**: JSONL records of changes to the Editorial JSON. Early imports from Đề Thi Tiếng Nhật needed many corrections, so their logs are long. Newer audits select a principal, inspect its pages, and record the resulting fixes. These logs are useful for tracing editorial changes. They live in `editorial-json/private/` because they were originally working records rather than reader documentation; they are included in this repository.

**rubi**: Ruby / ふりがな: small reading aids, usually hiragana above kanji.

**rubi-restore**: The project that adds suitable reading aids where the source material has lost them, mainly in Restored units. It was developed from ruby observed in approved scans, workbooks, and samples. See the [introduction](rubi-restore/README.md), [research history](rubi-restore/RESEARCH.md), and [datasets and downloads](rubi-restore/SOURCES.md).

</details>
