# Question explanations

Start the local website with `python serve.py` from the repository root. Open a covered paper and choose **Show explanation** below a question. Tap or click it, or press Enter or Space. Each answer can be reviewed separately. **Dictionary entries** opens the contextual senses and English translations. Choose **Settings → Behavior → Explanations → Hide** to close the panels and hide their controls. The default is **Show**. In exam mode, choose **Grade now** to make explanations available. Hiding listening transcripts also hides listening explanations. Printing omits the panels.

The localized control follows the reader language. The teaching notes are in English and preserve the Japanese words, quotations and sentence reconstructions. The question on the page supplies the original prompt. The site fetches one JSON file per covered reader from a pinned revision of [astraJLPT-Assets](https://github.com/astraJLPT/astraJLPT-Assets). If the download fails, the reader tries the same revision through jsDelivr. Both requests use the SHA-256 digest in the hosted file record. If both fail, the reader offers a retry at the top of the paper without resetting practice. The standalone HTML exporter embeds the same data for offline use.

## Editing a paper

Use `../astraJLPT-Assets/explanations/N5_workbook_2018.json` for a written example, including an ordering question with the star in slot two. Use `N5_12_2012.json` for a documented discrepancy. Each file identifies its unit and key source, lists its dictionary entries and maps question IDs to notes. IDs and correct answer numbers come from the current paper. Scored written questions also carry their original answer binding. Keep discrepancies and source comparisons in the JSON for editorial review. The reader omits these fields and retains the teaching references, dictionary citations and evidence. Preserve practice scores and key bindings.

- Give every option its own explanation, in the original order. Keep example questions separate from scored questions.
- Store the matching dictionary senses with their sources and translations. A missing definition should identify the unavailable source and the reason. Keep personal dictionary archives outside the website.
- Grammar notes include connection rules and direct references. An ordering note includes the full sentence and an order such as `2 → ★ 4 → 3 → 1`. Use the star position printed in that question.
- Each reading option has evidence in the form `[location, Japanese quotation, translation]`. Use a specific error description for each distractor.
- Listening notes use `<unit>.listening.json`, matching the listening fieldset IDs. Include the actual audio observation in `audio` and timestamped, attributed transcript evidence in each choice after checking the recording. The installer checks the quoted text and cue times against that question’s own transcript. Cue times are player navigation points. They can precede the beginning of speech. Missing audio remains unreviewed. See `N3_07_2010.listening.json` for examples of illustrated prompts, spoken choices and quick responses.

- When a printed listening item has a `?` in the key and no answer on the fieldset, use `"unscored": true` and `"answer": null`. Give the reason in the question's `source` and explain what the recording establishes. Preserve all printed labels and give each option neutral reasoning with transcript evidence. Omit `trap`. Include vocabulary. For July 2026 N3 問題1 Q1 the missing diagram prevents matching the actions to the letters. The note counts toward explanation coverage and never supplies a grade.

Keep a checkout of the asset repository beside Editorial or set `ASTRAJLPT_ASSETS` to its path. Publish reviewed JSON in `explanations/` on that repository's main branch and fetch its latest main branch locally. From Editorial, run the following commands.

```sh
python pdf-render/web-tools/explanations.py --write --pin
python pdf-render/web-tools/explanations.py --coverage
python verify.py
node pdf-render/web-tools/test_explanations.cjs
```

The first command compares the JSON bytes to the Git objects on the asset checkout’s `origin/main`, verifies the content against the paper, pins changed files in `pdf-render/contracts/hosted-assets.json` and refreshes reader tags and package records. Omit `--pin` to reinstall the current release. The coverage check counts a written paper as complete only when it has notes for all of its scored questions and worked examples. The scope comes from the paper cards and listening links on the five current N5 through N1 level pages. The separate historical archive is excluded. The tool rejects notes without a corresponding catalog link. The browser tests use Playwright and can take one or more unit IDs as arguments. Append `.listening` to test a listening reader, for example `N3_07_2010.listening`. Only covered questions get controls. A stale binding or missing download leaves the practice page usable.
