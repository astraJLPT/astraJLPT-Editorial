# Regenerating the accepted written editions

The authoritative inputs are in [editorial-json](../editorial-json/README.md). Each unit has one `editorial_<unit>.json` and its installed final `ruby_<unit>.json`. There is no second `preprocess/` copy. Current workbook IDs identify their publication year; expanded practice sets have explicit set IDs. [The versioned alias map](../editorial-json/unit_aliases.json) connects ten historical sitting-like IDs to these current identities.

All 204 release editorials use schema `4.1.0`, with separate modern and historical validation/presentation policies. The release omits legacy root `sources`, HTML import line numbers, unused question weights/categories, listening documents, redundant survey/review pointers, inspection receipts and repeated descriptive metadata. Answer explanations, exact question content, source ruby, final restoration sidecars, effective layouts, defaults and validated source/page facts remain. The local workspace's `preprocess` editorials are not migrated.

Active defaults and asset paths are relative to the repository root, such as `pdf-render/schema/N1/defaults.json` and `editorial-json/assets/...`. The ruby sidecar path remains relative to its editorial. `src/...` identifies the external source tree and can be retained when that tree is hosted separately; generating these editions uses the packaged rendering resources. `source-set:UNIT` is an explicitly reference-only identity for a frozen workbook source-set manifest, not a filesystem path. Its original hash and member identities remain in the accepted contract. Frozen research/audit records can retain original logical paths; the resource map supports those records without requiring a local `preprocess` directory.

STAR solutions are stored on scored questions in the editorial JSON; see [the STAR contract](../editorial-json/STAR.md). The web adapter reads those canonical records directly. The printed payload excludes solution metadata, so aggregate question-group/section typography bindings remain unchanged. STAR evidence separately binds the authored question ID, stem, ordered options and key, excluding the solution record itself and display-only ruby restoration.

Existing browser answer tokens remain in the installed HTML shells and are reused only after checking both the answer-token list hash and the accepted semantic question digest for that rendition. This preserves saved answers through metadata-only migration without storing a second question-token map. Later question or token changes require explicit review and refreshed reader bindings; harmless shell reserialization does not invalidate the tokens. The accepted contract's ruby release ID is unchanged because annotation contents and decisions are unchanged; `editorial_schema_version` separately identifies the v4 storage contract.

Keep [astraJLPT-Assets](https://github.com/astraJLPT/astraJLPT-Assets) next to the Editorial checkout or set `ASTRAJLPT_ASSETS` to its location. Native and web builds temporarily restore the selected source files at the paths expected by the sealed renderer. The PDF installer checks builds against the pinned release and writes accepted PDFs to the companion checkout only when invoked with `--write`.

Use Python 3.14 and LuaLaTeX (LuaHBTeX 1.24.0 / TeX Live 2026 for the recorded comparison). Install the pinned Python dependencies in an environment outside versioned files:

```sh
python -m venv .venv
# Activate .venv using the command for your shell, then:
python -m pip install -r pdf-render/requirements.txt
python pdf-render/render.py --unit N4_workbook_2018 --variant both
```

Install a full TeX Live distribution with LuaTeX-ja, fontspec, lua-ul, tabularray, mdframed, tikz, TeX Gyre and the standard LaTeX packages. Add `lualatex` to PATH. Alternatively, set `ASTRAJLPT_LUALATEX` to your own executable path. The code discovers the checkout from `__file__` and sets its TeX resource root in the child process; no drive, username or working directory is assumed. Full pinned fonts are unpacked under `fonts/`, deduplicated by SHA-256. Their bytes and roles are unchanged. `fonts/manifest.json` records the exact files; inclusion does not establish new redistribution permissions.

```sh
python pdf-render/render.py --all --variant both --no-compile
python pdf-render/render.py --all --variant both
python pdf-render/install.py --all
```

The first command validates composition and native TeX emission for all 204 paired owners. The second compiles them. Regular PDFs go to `output/`; no-rubi PDFs go to `outputnorubi/`. Both directories, intermediate TeX, font caches and diagnostics are ignored. The published accepted PDFs remain under [`astraJLPT-Assets/pdfs/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs) and [`astraJLPT-Assets/pdfs-norubi/`](https://github.com/astraJLPT/astraJLPT-Assets/tree/main/pdfs-norubi); rendering does not replace them automatically. The [listening booklets](#listening-booklets) have a separate renderer.

The last command checks all 408 build receipts, file sizes and SHA-256 hashes against the accepted installation. Run it in a clean copy after compiling both variants. A discrepancy needs review before any installation. The installed inventory, collection and reader metadata must agree with the reviewed PDFs. `python -B verify.py` checks those bindings even on a checkout without local builds.

`contracts/accepted-release.json` replaces the historical runtime dependence on handoff directories and parent release snapshots. It records the fully validated current roster, editorial and sidecar hashes, accepted annotation digests, public identities, exact source/page facts and typography digest transitions. The compositor still checks field hashes, task protection, overlaps, IDs, source ruby, layouts and image exceptions. The contract does not grant approval to new source material. Altered authoritative inputs require explicit review and a new contract; do not silence a failed hash check.

`contracts/source-references.json` distinguishes locally available principals from validation-only historical evidence. Some alternate scans and superseded research witnesses are not included. Their frozen hashes and accepted facts remain explicit. Actual rendering resources are local and hash-checked; a reference-only record is never opened as a substitute file. `contracts/resource-map.json` resolves old logical provenance IDs such as `preprocess/...` into the current package layout. It contains no workstation path. Active historical artwork has been retained under deliberate resource bindings rather than deleted because of its former directory name.

HTML is delivered as the verified static site. Its maintained shells, shared CSS, illustrations and font subsets are preserved. Native body projection code and source CSS/JavaScript are included in `web-tools/` and `web-src/`. To verify or refresh reader bodies against those existing shells:

```sh
python pdf-render/web-tools/rebuild.py --unit N4_workbook_2018
python pdf-render/web-tools/rebuild.py --unit N4_workbook_2018 --write
```

Omitting `--unit` checks all owners. Selected-unit rebuilding prepares and validates the entire batch in memory before `--write` installs changed files. Without `--write`, it reports the exact changed-file list and writes nothing. Checks compare authored text/ruby once, excluding generated visual duplicates, and preserve stable IDs and the accepted answer tokens. Installation restores prior bytes if a write fails.

### December 2026 written editions

All three December editions use same-level defaults. N1 and N2 share a restoration release. For those editions the accepted contract binds the December rubi release, the selected Xianyu member and its written pages, each authored question and its answer, and the local companion outputs. Both principal PDFs are Restored sources in `additional-assets/principals/`. The practice catalogs link to them on GitHub. Review pages show their repository paths and page references.

N3 is a partial reconstruction with five vocabulary and five sentence-composition questions. Its [witness manifest](../editorial-json/private/N3/N3_12_2026/principal_source_set_N3_12_2026.json) identifies 25 original JPEGs. This Restored [image set](../additional-assets/principals/N3_12_2026/README.md) lives in the repository. Its catalog and reader open the GitHub folder. Review citations link to individual images. The logical paths in `principal-assets.json` resolve through `resource-map.json`. The full N3 reader timer uses 30 plus 70 minutes. The shortened PDFs list these times only for reference. Unfilled STAR placements remain unverified and full-order reveals are held.

From the repository root, regenerate the PDFs, install the hash-verified pairs, and reproduce the reader shells, review pages, catalogs and derived assets with the following commands.

```sh
python pdf-render/render.py --unit N1_12_2026 --unit N2_12_2026 --unit N3_12_2026 --variant both
python pdf-render/install.py --unit N1_12_2026 --unit N2_12_2026 --unit N3_12_2026 --write
python pdf-render/web-tools/first_reader.py --unit N1_12_2026 --unit N2_12_2026 --unit N3_12_2026 --write
python pdf-render/web-tools/first_reader.py --unit N1_12_2026 --unit N2_12_2026 --unit N3_12_2026 --check-fonts
python pdf-render/web-tools/rebuild.py --unit N1_12_2026 --unit N2_12_2026 --unit N3_12_2026 --refresh-reviews
node pdf-render/web-tools/test_reader_runtime.cjs --note-reflow --unit N1_12_2026 --unit N2_12_2026 --unit N3_12_2026
python build_ai_ready_json.py
python build_ai_ready_json.py --check
python verify.py
```

Run `install.py` and `first_reader.py` without `--write` to compare the regenerated outputs with the installation. The scoped font check validates the linked profile and its cache key, derives required characters from the native fonts and compares any remaining supplements byte for byte. December N1, N2 and N3 now share the standard profile. The browser reflow check uses Playwright with Chromium and verifies both rubi settings at desktop and phone widths.

Scoped rebuilding reuses installed shared CSS class identities and keeps new uncommon styles inline. It resolves font profiles from existing pinned font subsets, verifies selector glyph coverage, and never regenerates shared font binaries. It updates the selected readers and any required profile CSS only; application assets, practice data, catalogs, unrelated pages and historical evidence are not refreshed. Each unit has one HTML reader with a rubi display preference and links to both installed PDFs. Its metadata records their hashes in `release_sha256` and `norubi_pdf_sha256`.

Use `--refresh-reviews` only when the selected public case/difference registers also need refreshing. A full-site runtime/practice/style refresh requires the separate `--refresh-shared-assets --write` option and cannot be combined with `--unit`. This is maintenance of the packaged site, not a replay of historical release assembly.

Review disclosures display two-space JSON in HTML text nodes. The generator escapes `&`, `<` and `>` there and leaves quotation marks literal. Attribute and script escaping remain separate. Run `python -B pdf-render/web-tools/review_json.py --check` to check the installed reviews. Use `--write` to normalize old quote entities in the assessment and full published records only. This preserves installed historical identities, image links and surrounding markup. Refresh package hashes and size records after installation.

The November 2026 sample presentation repair uses sample-only selector typography and source-bound heading/section settings. Modern `heading_number_boxes` bindings are consumed by both native PDF and HTML rendering; historical numbering remains under its existing adapter. The two samples have unboxed cloze introductions and boxed 5/9 heading endpoints; N5 composition labels remain outside their frames and the Anna note uses the existing folded-corner frame. Canonical wording, answers, source ruby and restoration sidecars are unchanged.

### Georgia and Times New Roman on the website

The wordmark, headings, language picker and margin digits use the local face first. The [CSS source order](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@font-face/src) lets the browser fetch a subset when it cannot resolve the full or PostScript name. Both names are `Georgia` for the upright face. The Latin fallback range keeps WebKit from downloading Times New Roman to measure a closed menu. A separate Vietnamese fallback uses the same URL for glyphs missing from an older local face. Han characters keep the browser's serif fallback. Standalone readers use local serifs and omit these web font files.

Rebuilding requires the separately licensed Georgia 5.59 Regular and Bold Italic and Times New Roman 7.00 Regular. The [Windows font terms](https://learn.microsoft.com/en-us/typography/fonts/font-faq#web) alone do not cover subsetting, conversion, self-hosting or redistribution in a public repository. Keep `georgia.ttf`, `georgiaz.ttf`, `times.ttf` and any private documents in the ignored `additional-assets/fallback-fonts/` directory. Normal site builds use the installed WOFF2 files and need no private inputs.

Use the pinned dependencies in `pdf-render/requirements.txt`. Run these commands from the repository root to regenerate the subsets and update the shared stylesheet and page cache keys.

```sh
python -B pdf-render/web-tools/interface_fonts.py --write
python -B pdf-render/web-tools/locale_assets.py --write
```

Omit `--write` from both commands to check reproducibility. The subset builder checks the source hashes, glyphs, hinting, metrics and embedded notices. When adding a language, check the heading templates and picker name against the character sets in `interface_fonts.py` and the ranges in `web-src/interface-fonts.css`. Run `node pdf-render/web-tools/test_interface_fonts.cjs` with Playwright for Chromium, then set `ASTRA_ENGINE` to `firefox` and `webkit` in turn. The test uses a local HTTP server with cache headers. It changes local names only in test responses. Refresh the package records for the accepted files and run `python -B verify.py`.

### Paper fonts and offline readers

Web fonts use WOFF2 with Brotli from `requirements.txt`. The collection build derives paper faces from native programs and checks retained glyph coverage. Full source programs remain unpacked in `fonts/`, including PDF-only Heros Bold and the Type 1 CMEX10 and LCIRCLE10 programs. `fonts/AMS-OFL.txt` accompanies those two AMS fonts. Their recorded hashes preserve the exact sources. TeX still needs its engine, metrics and packages, and continues resolving these Type 1 faces through its font map. Copying the programs does not replace that TeX configuration.

Font-profile identities use logical source hashes and collection indices, independently of the compressed filename. `contracts/resource-map.json` explicitly maps these logical identities to installed WOFF2 payloads, including the reviewed N2 2018 Kyoka source whose web subset is byte-identical to the shared Kyoka asset. Scoped rebuilding verifies the source and installed payload hashes and never guesses a replacement by family name. The full builder emits WOFF2 with a format-specific subset cache key while preserving source identities and deduplicating only identical derived payloads. When installing newly generated fonts, refresh their explicit bindings and package inventory after validation.

Standalone HTML files are unsupported. The existing `standalone_html()` helper in `web-tools/web_assets.py` is a maintenance utility. Test language switching on the packaged website with its `locale/` directory.

The collection uses 25 shared paper WOFF2 files. All former December supplement characters are reserved on their corresponding faces. The source mapping still distinguishes 26 native programs, including the two Kyoka identities whose subsets must match byte for byte. The interface fonts and published PDFs are independent of this process.

#### Admitting a paper and rebuilding the shared faces

1. Prepare the new or revised reader and review using the scoped workflow above. Run `first_reader.py --unit UNIT --check-fonts`. A new or changed document has no approved omissions. The checker searches the complete projected text and ruby for missing characters supported by each native face. For a scoped admission, review the native extensions returned by `reader_font_extensions.prepare`, register their files and bindings in `reader-font-extensions.json`, refresh the affected profiles and repeat the check. Leave unrelated profiles in place.
2. Run `python -B pdf-render/web-tools/shared_font_roles.py` after updates to CSS, labels, scripts, reader markup or reviews. It checks generated labels, font mappings and cache keys on the launch roster, including Settings and hidden rubi. The scanner verifies the installed script bundle before excluding interface translations. CSS and script literals still contribute to the general paper repertoire. Only a matching document hash can reuse a recorded role omission. Address any uncovered glyph from its pinned native source.
3. For a collection update, start from the current reader projections and use a **new** destination outside the site. The commands below build an overlay. They do not install it. Use the pinned dependencies and Playwright Chromium. The legacy `font_subsets.py` checks existing web files and cannot restore coverage.

```sh
python -B pdf-render/web-tools/paper_fonts.py pdf-render/work/new-faces
python -B pdf-render/web-tools/paper_font_profiles.py pdf-render/work/new-faces pdf-render/work/new-profile whole
```

The native builder checks the accepted roster and rechecks changed reader projections before recording omissions. It retains all OpenType layout features, expands CFF subroutines before standard WOFF2 compression, and compares character mappings, retained outlines, horizontal and vertical advances, effective CFF instructions, hint programs and line metrics. The production profile keeps one Ryumin cache URL for both the Japanese body and the narrower numeric and Latin roles on modern Kyokasho readers. The experimental `--experiments` option also emits the derivative and complementary payloads for the `derivative` and `split` overlays.

4. Compare the overlay to a clean Git baseline and repeat the native build in a second directory. After review, copy the verified `assets` and HTML from `new-profile` into the site and `new-faces/reader-font-roles.json` into `pdf-render/contracts`. Use `new-profile/retired.json` as a removal checklist. Check references before removing obsolete profiles and supplements. Keep the checklist and experimental files outside the site. Update `resource-map.json`, the extension register, affected accepted runtime hashes, the release digest, package inventory, size and validation evidence. Run the scoped checks again. To compare all installed faces and the role contract to a fresh build, run `python -B pdf-render/web-tools/paper_fonts.py pdf-render/work/recheck --check`.

#### Browser comparisons

Use a local Git SHA and actual unit IDs. The default reader is December N1. Set `ASTRA_FONT_SITE` to a staged overlay for pre-installation tests. Missing paper assets and requests for retired files fail. Omit the variable to test the installed site. `ASTRA_FONT_REFERENCE` can point at another staged design for an isolated comparison. Only unchanged resources are served from the specified Git revision when using overlays.

```sh
node pdf-render/web-tools/test_font_performance.cjs BASE_SHA N1_12_2026 N2_12_2026 N3_12_2026 N4_workbook_2018 N5_07_2025
node pdf-render/web-tools/test_font_decode.cjs BASE_SHA N1_12_2026 N2_12_2026 N3_12_2026 N4_workbook_2018 N5_07_2025
node pdf-render/web-tools/test_paper_fonts.cjs BASE_SHA N1_12_2026 N2_12_2026 N3_12_2026 N4_workbook_2018 N5_07_2025
```

Run each performance test separately on an otherwise idle machine. The navigation test alternates builds over cacheable loopback HTTP at 390 and 1280 px. Profiles use 50 Mbps at 1× CPU, 20 Mbps at 4×, 5 Mbps at 6× and a 1000 Mbps link at 6× to isolate CPU costs. Set `ASTRA_FONT_JOURNEYS=all` and supply only the hash to run direct reader, level and Settings transitions. For focused reruns, select comma-separated `ASTRA_FONT_WIDTHS` or `ASTRA_FONT_MBPS` and set `ASTRA_FONT_RUNS` to at least three. `ASTRA_FONT_SAMPLES` appends raw paired samples to a local file.

The harness rejects increased requests or font bytes, transfers on a fully cached repeat, broken fonts and confirmed timing regressions. Warnings trigger independent repeats of at least nine samples at unchanged limits. The decode test measures Chromium's font worker separately. The visual test compares text fragment positions with both rubi states, actual rendered font identities, cold requests and December glyph pixels. See [the measured comparison](contracts/paper-font-benchmark.json) for medians, median absolute deviations, CPU thresholds, reruns and the reasons for retaining one Ryumin file.

#### 18 December 2026 comparison

The launch revision was `e44dc77ff2fffbc9d4d8b0da7b0ec95e9fc1ec29`. Each pair below shows launch → consolidated. The cold phone test used 390 px, 5 Mbps, 100 ms latency and 6× CPU slowdown. Ready includes font readiness and two animation frames. Decode CPU comes from a separate unthrottled Chromium font thread trace. All times are medians in milliseconds. Cached repeats transferred zero font bytes.

| Paper | Cold font requests | Cold font bytes | Ready | Main thread CPU | Decode CPU |
| --- | ---: | ---: | ---: | ---: | ---: |
| N1 December 2026 | 8 → 7 | 4,470,808 → 3,906,444 | 9,957 → 9,612 | 1,531 → 1,492 | 102.1 → 83.6 |
| N2 December 2026 | 8 → 7 | 4,464,228 → 3,906,444 | 9,299 → 8,355 | 1,170 → 1,128 | 99.2 → 81.8 |
| N3 December 2026 | 4 → 4 | 3,052,520 → 2,898,500 | 6,093 → 5,820 | 281 → 276 | 68.5 → 60.4 |
| N4 workbook 2018 | 7 → 7 | 6,031,440 → 4,582,216 | 11,137 → 8,808 | 1,088 → 1,037 | 132.8 → 94.7 |
| N5 July 2025 | 8 → 8 | 6,027,220 → 4,560,840 | 11,015 → 8,613 | 854 → 796 | 138.6 → 95.2 |

The deployed site went from 890,091,859 to 882,116,045 bytes. Shared faces went from 17,272,108 to 9,545,128 bytes. All 18 supplements (228,004 bytes) and three extension-only stylesheets were retired. The four interface files still occupy 153,696 bytes. Of 204 readers, 141 use Ryumin for the body and 63 use Kyokasho, including 19 historical 3級 papers. Of 24 modern Kyokasho readers that declare secondary Ryumin, 23 use it. The N5 2018 workbook does not fetch it.

Across all 14 modern N4 readers, median cold font bytes per reader fell from 6,858,440 to 4,748,778. Across the ten modern N5 readers they fell from 5,758,332 to 4,446,264. Every one of those readers downloaded less at both widths. The savings ranged from 10.9% to 34.3%. Review pages also gained coverage for 28 Han characters that previously relied on system fallback.

- The single shared 2,195,148-byte Ryumin keeps the same cache entry for Japanese, numerals and Latin. It cuts total cold font bytes by 24.0% on the N4 workbook and 24.3% on July N5.
- Binding a separate 93,368-byte derivative to the 45 observed narrow-role characters brought those cold loads down to 2,480,436 and 2,459,060 bytes. It also added one download in either direction between N4 and N1. On a direct N4 workbook → July 2026 N1 visit at 50 Mbps, the second reader needed 3,225,232 bytes against 1,431,708 at launch. In the nine-pair recheck, readiness went from 761 to 1,210 ms and main thread CPU from 536 to 796 ms.
- The disjoint common split used that derivative plus a 2,158,592-byte complement. It cost one extra request and 56,812 bytes per cold December N1–N3 visit compared with the single file. On the fast 6× CPU profile, N1 readiness rose from 5,912 to 6,299 ms and N2 from 5,304 to 5,538 ms. Both split designs failed the download safeguards.

The comparison covers 12 readers at both widths on four profiles. Each of 18 direct journeys ran at 390 px and 50 Mbps, then at 1280 px with the 1000 Mbps link and 6× CPU slowdown. First paint varied enough to trigger two warnings that persisted in nine-pair rechecks. Both passed larger independent series at the original limits.

- Cached desktop N5 showed two clusters around 170 and 340 ms on both builds. An independent 21-pair test measured 180 ms on both builds. Across all 33 pairs the medians were 176 and 180 ms.
- At 6× CPU, the N4 workbook → July 2026 N1 recheck showed 156 → 280 ms. A separate 24-pair run with each build going first 12 times measured 216 → 164 ms. Across all 36 pairs the medians were 168 → 166 ms for first paint and 4,349 → 4,281 ms for readiness. The initial frame preceded DOM interactivity in every sample.

The report retains the timing warnings, the individual first-paint samples and an earlier experiment with an extra intervening HTTP page. Chromium throttling approximates slower hardware. It cannot predict every device's font cache or paint scheduling.

#### Application initialization

The application normalizes the progress display before restoring preferences and attaching controls. Generated pages include three built-in themes. The reader loads the other 187 from the shared catalog and reuses a complete cached catalog when possible. Palette previews still reuse the shared stylesheet, and the color editor remains shared. Saved first-try booleans are preserved; pending results are recorded when feedback appears. Paper records store bindings only for answered questions. Run `node pdf-render/web-tools/test_app_initialization.cjs` with Playwright available to Node to check current/cached shells, saved choices, manual grading, palette search and spacing, and text-size controls at desktop/mobile widths. Both this test and `test_reader_runtime.cjs` support `ASTRA_ENGINE=firefox` or the default `chromium`; `ASTRA_BROWSER` can select an executable for that engine. The tests use isolated browser profiles and in-memory fixtures without writing repository files.

Runtime maintenance uses `rebuild.install_runtime_assets()` and `rebuild.refresh_asset_versions()` without regenerating paper bodies or fonts. The refresh installs the level-label fallbacks and PNG derivatives. `additional-assets/boar-original.png` preserves the full original. The footer uses a 264 × 176 PNG at 66 × 44 CSS pixels, and the favicon is separate. `test_timer_ui.cjs` checks the timer lifecycle and `test_reader_runtime.cjs` checks browser resizing and saved progress. Set `ASTRA_LAYOUT_BASELINE` to a local Git commit when comparing reader geometry with an earlier runtime.

The packaging verification record is in `contracts/package-validation.json`. At the earlier schema-v4 migration, comparison with the saved v3 baseline covered all 201 units: 402 native bodies, all authored covers, 402 HTML bodies, navigation, answer tokens, and rendering assets. Ten regenerated PDFs covered modern restored, workbook 2012, workbook 2018, early historical, and reconstructed historical-cover cases, both editions. All 266 sampled pages preserved extracted text, dimensions, and exact 96 dpi RGB pixels. Six regenerated PDFs were byte-identical; the workbook files had equivalent content with different PDF object serialization after font deduplication. That migration left the installed PDFs and website bytes unchanged.

Run `node pdf-render/web-tools/test_reader_runtime.cjs --note-reflow` for the focused reader regressions. Use `--note-reflow-corpus` to check all 204 papers at 1280 px Original/100%, 375 px Standard/Auto and 320 px Compact/200%, with rubi shown and hidden. Set `ASTRA_ENGINE` to `chromium`, `firefox` or `webkit`. These checks include page overflow, clipped text, printed note boundaries and painted collisions around historical circles. At 320 px they also check that short word groups and quotation marks stay together and that the two memo colons follow their labels. Run `--reader-fit` in each engine to compare the 気概 and これほど paragraphs against commit `326b0f72` at 1024, 1280, 1440 and 1920 px with Standard spacing and both sizing controls on Auto. Run `--vertical-notes` to check the two historical vertical circles and compare ordinary vertical notes with `f18ed014`. The enlarged park notice is also checked at 768 px with 200% text.

The reflow checks also measure partially clipped glyphs, answer blanks, scanned spelling choices, overlapping pairs of answers, narrow dialogue and document columns, and detached definition colons. The desktop fit check delays the spelling scans in `N5_workbook_2012` until after the first layout, then checks the same choices through a phone resize and a return to desktop. Scrolling tables retain their own viewport. Runtime fallbacks release individual indents and grid tracks without changing the passage line spacing.

## PDF line spacing

The first LuaLaTeX pass measures reference labels and raised text on adjacent, justified lines. The renderer compares their facing font outlines with a 0.5 PDF point clearance. An isolated note or two annotations at unrelated positions keep the ordinary baseline distance. For a circled reference competing with furigana in the 23.11 pt setting, the local preset is 27 pt. Greater measured needs round up to the next quarter point. Glossary conflicts keep the native reserve. Explicit clearance and other authored dimensions take precedence. The renderer keeps the reference attached to the first cluster and preserves the placement of the reading over its base.

The next pass applies the resulting interline gaps. If a reduction pulls text across a page boundary, rendering restores individual reserves and checks the printed pages again. An unresolved change stops assembly for review. Inspect the affected unit's work directory for `clearance.tsv` (measured glyphs), `clearance-targets.tsv` (applied pitches) and `clearance-pages.tsv` (printed reserves). The installed PDF comparison also checks the final pages after cover and booklet assembly.

The regular N2 2006 edition was published with seven measured spacing reductions. Its original unadjusted pass has a different break between physical pages 11 and 12. For this rendition the renderer requires the approved body after spacing has stabilized. The `clearance_body_sha256` value in the accepted release hashes the concatenated binary SHA-256 digests of the 26 uncompressed body page streams in order. This checks the text and drawing commands without depending on temporary PDF container IDs. The installer still checks the entire assembled PDF against its accepted hash.

Historical brackets follow the first and last baselines of the enclosed text. Stepped exercises, dialogue openings and vertical insets have their own spacing rules. Run `python -B -m unittest discover -s pdf-render/tests -p test_line_clearance.py` to check the policy and the published examples.

Closing-brace choice groups in the HTML reader retain the ordinary answer indent inside their scroll viewport, including space for the answer-cell border. Opening-brace groups retain their source-bound shared-phrase placement. Run `node pdf-render/web-tools/test_reader_runtime.cjs --braces` to check all 29 groups at desktop, phone and enlarged-text sizes, with rubi shown and hidden. `--llm-settings` checks that disabling Export to LLM hides its subordinate settings while preserving saved preferences and unsaved prompts.

### Example answer boxes

Modern examples center the visible れい and （例） together, using the ink center for the printed typeface. This keeps the reading gap and the four bubbles fixed. Historical N3 examples use their own reading gap. The tall historical N4 rows (answer baseline over two em) move （れい） and all four bubbles by the same amount, centering the group while preserving the relative baseline. The shorter N4 rows keep their original placement. Each adjustment preserves the cell dimensions used by the table. Check the installed examples in both editions with `python -B -m unittest discover -s pdf-render/tests -p test_example_cells.py`.

## Publication ID migration

The later ID migration preserves all 402 installed PDF byte streams and the content of all 402 reader bodies. It compares native body and cover TeX for both renditions of the ten renamed units. Active editorial/sidecar paths, schemas, layout owner bindings, collection metadata, and accepted contracts use the new IDs. Eight workbook PDF filenames retain their already-correct publication names, such as `N4_2018.workbook.pdf`; the two expanded-set PDF filenames use their new set IDs. No printed content is relabelled by this migration.

The supported renderer and HTML-check commands accept either current IDs or the ten legacy aliases. Era dispatch and historical applicability checks resolve the original identity where needed to preserve accepted rendering. Frozen source manifests, source observations, research decisions, historical audit entries, annotation IDs, and public case/difference IDs remain historical. New fixlog entries are appended to each unit’s JSONL ledger under the editorial record contract. The intermediate body PDF’s legacy identifier metadata is preserved; the accepted final PDF title still comes from its public-output contract.

Reader URLs use current unit IDs. Aliases in `papers/` and `reviews/` redirect with their query strings and fragments. The separate `papers-norubi/` HTML URLs have been retired. The page-data `storage_unit` preserves the old browser key for renamed readers, and existing answer tokens are unchanged. The shared application uses that key before falling back to `paper.unit`. This preserves local progress on the same browser/origin; it does not transfer storage between origins.

### Workbook classification and downloads

The current 204 units comprise 68 Base, 10 Workbook, 121 Restored and 5 Sample units. Eight standalone workbook editions have evidence base 0. The N1 and N3 expanded sets keep their `practice_set` identity and evidence base 100. Each contains the full scored written portion of the corresponding 2012 workbook. The registry and frozen mappings establish which questions belong to that publication.

All ten use the modern native cover generator, including the second booklet in N3–N5. The publication heading replaces the sitting date. The standalone editions show the times printed in the 2012 and 2018 volumes, including the earlier N4 and N5 allowances. The expanded sets are untimed and show the full set's question count and the number of additional questions. Each booklet reports its own compiled body length. The no-rubi edition uses the same reviewed cover spans as other modern papers.

The renderer needs no access to the download mirror. During assembly, PyMuPDF subsets the fonts of each workbook cover in memory before inserting it. The body retains its original fonts and page streams.

After reviewing and installing a new PDF pair, update the regular PDF hash in `web-src/collection.json` and both hashes in the reader. Refresh the catalog PNG separately from the installed regular PDF. For example, run these commands from the repository root.

```sh
python -B pdf-render/web-tools/first_reader.py --covers-only --unit N4_workbook_2018
python -B pdf-render/web-tools/first_reader.py --covers-only --unit N4_workbook_2018 --write
```

Repeat `--unit` for a batch. The first command reports stale thumbnails. The second updates those PNGs in place without rebuilding reader or level pages. Check both editions and their thumbnails with `python -B -m unittest discover -s pdf-render/tests -p test_workbook_release.py`. Refresh the package records and run `python -B verify.py`.

Both the renderer and the site now use `N1_set_2011_2012.workbook.pdf` and `N1_set_2011_2012.workbook.norubi.pdf`, with the same convention for N3. Direct links to the earlier PDF filenames need updating. The resource map resolves historical file references within the package. Reader URLs, storage keys and answer bindings are unchanged.

The filename migration preserved the original PDF bytes. A later collection-wide audit applied the grammar frame fix from `483cf304` to earlier PDFs, including page 11 of N1 and page 12 of N3. The white background now prints before the left border so it cannot obscure the line at reduced zoom.

The temporary [Official Download mirror](../additional-assets/OfficialDownloads/) is separate from the principal sources. To switch back to the JLPT catalogue, set `MIRROR_WORKBOOKS = False` in [source_links.py](web-tools/source_links.py) and run `python -B pdf-render/web-tools/practice_pages.py --workbook-links`. This refreshes the workbook links on levels, readers and multi-part sources without rebuilding bodies or shared assets. Refresh the package records and run `python -B verify.py` after either switch.

### Sample timing and local upgrades

December 2026 N2 Q23 changed only the extent of its underline. The accepted `previous_answer_tokens` entry sets `retain_for_storage` so older tabs can still read a saved choice. The reader accepts both reviewed bindings and uses the original one when saving. Reserve this flag for reviewed markup changes that preserve the question, option order and key. Wording and answer-key revisions still migrate to the current binding.

The five 2009 samples default to 63, 56, 48, 44 and 30 minutes from N1 through N5. [Sample timer records](web-src/sample-timers.json) keep each approved limit, character counts and source revision. N1 and N2 use the counts from `b7eda990`. N3 through N5 retain their counts from `c56230c4`. Each timed booklet uses the sample count divided by the median of its three reference counts. Multiply by the booklet allowance, sum the estimates and round once to the nearest minute.

Run `python -B pdf-render/web-tools/practice_pages.py --estimate-sample-timers` to compare today's markup with those limits without writing files. Changes in the representation of glossary labels and blanks affect the counts. Review the inputs and minutes together before revising an allowance. Ordinary reader generation checks the recorded inputs and preserves the published estimates.

For an upgrade from `c9e92944`, keep the same browser profile and origin. Existing N1 and N2 sample timers keep their saved limits, including the previous defaults of 62 and 55 minutes. Choose **use exam limit** to adopt the new allowance while keeping elapsed time. **Reset timer** clears elapsed time and keeps the current limit.

A running timer includes time away even when hidden. A completed paper keeps its displayed time frozen while real elapsed time can continue. Test the upgrade with `node pdf-render/web-tools/test_reader_runtime.cjs --upgrade` in a Git checkout containing that commit. The test uses isolated browser storage and checks saved answers, reading position, preferences and timer state.

Run `node pdf-render/web-tools/test_reader_runtime.cjs --upgrade-main` for upgrades from the last written-only main commit, `7e812698`. It also checks a switch with full browser storage and a completed review with an older tab still open. The written timer keeps its existing key. A temporary `listeningReview` record identifies the frozen clock to resume if an older tab rewrites the timer during listening. Returning to the paper or forgetting saved data clears that record.

## Listening booklets

From the repository root, install the pinned Python packages in `pdf-render/requirements.txt` and run the following commands. The listening build works offline using the installed HTML, original illustrations, [reference scans](../additional-assets/listening/) and local fonts.

```sh
python -B pdf-render/web-tools/listening_pdf.py --write
python -B pdf-render/web-tools/listening_pdf.py
python -B pdf-render/tests/test_listening_pdf.py
node pdf-render/web-tools/test_listening.cjs --inventory
```

The first command installs both editions together. The second checks for stale files without writing. Add `--unit N2_07_2018` to either command to target one sitting. The readback tests check the text of the choices, section bookmarks, image counts, scoring tables and page dimensions. The browser tests exercise the PDF links with and without JavaScript.

After changing the audio reader inputs, rebuild the listening HTML with `python -B pdf-render/web-tools/listening.py --write` before building PDFs. The HTML builder also accepts `--cache PATH` for a pinned local copy of the EPUB and subtitle files. The PDF build reads only the questions, notes, figures and reviewed keys. It excludes the replay transcript and self-check from the question pages. The six listening-only dates use their own IDs, regardless of redirects on the written side.

The [print data](web-src/listening-pdf/) holds the July 2025 N1 transcription, level examples and printed variants of individual choices. The remaining readings come from the reader. The renderer embeds subsets of the same Japanese and Latin font programs used by the written editions. It keeps each base line at the same coordinates when omitting rubi. Scanned labels inside an illustration remain part of that illustration in both editions.
