# Interface translation review

Pick one row below, read the messages together and suggest a change by key. Even a single button or warning is worth checking. See the [editing instructions](README.md#working-with-the-json) for placeholders and JSON formatting.

## Available dictionaries

All translations cover the keys in [en.json](en.json). Check a message in context using the language selector in the astraJLPT banner. You can switch languages without leaving the paper.

| File | Review status |
| --- | --- |
| [ar.json](ar.json) | Modern Standard Arabic. AI translation available on the site, awaiting human proofreading. See also the [Arabic README](../../README_ar.md). |
| [id.json](id.json) | Reviewed by the maintainer. Preserve the Indonesian distinction between a paper and a question, and the existing prompt terminology. |
| [ja.json](ja.json) | AI translation awaiting human proofreading. See also the [Japanese README](../../README_ja.md). |
| [vi.json](vi.json) | Incorporates [PR #2](https://github.com/astraJLPT/astraJLPT-Editorial/pull/2) and the subsequent Vietnamese proofreading pass. The technical review covered incomplete papers, time used, customization counts and option numbers. |
| [zh-Hans.json](zh-Hans.json) | Approved after a first read. Check wording in context. |
| [zh-Hant.json](zh-Hant.json) | Approved for use. A further proofreading pass is planned. |

For Arabic, try a paper from an older level and a partial paper on a phone. Check the order of question ranges, the timer, and the two numbers in the score. In the export preview, the arrow shows the order in which the instructions and JSON are copied.

Prioritize actions that delete data, disclose answers or change how a learner understands a score. Check the visible button, the dialog and the result together.

## Choose a small task

| Feature | Read together | What to check |
| --- | --- | --- |
| Language | `language.*` | Check that the loading message and retry action make sense in the current language. |
| Saving | `browser.saved`, `browser.saveOff`, `browser.forgetConfirm`, `browser.resetConfirm`, `settings.browser.*` | Saving is local to the browser. Forgetting deletes saved data and turns saving off. Resetting settings has a different scope. |
| Answers | `practice.unclickHelp`, `practice.clearConfirm`, `practice.autoSpoilHelp`, `practice.spoilAllHelp`, `practice.spoilConfirm` | Clearing one choice resets its first try. Clearing the paper removes answers and practice counts. Auto-spoil reveals a correct choice. Spoil all fills every correct answer. Keep the joke and the warning. |
| Grading | `grade.gradeNow`, `practice.timeUsedHelp`, `practice.realTimeHelp`, `practice.frozenExam`, `practice.partial` | Time used freezes once every question has been attempted. Grade now captures real time. Only available questions count toward a partial paper’s score. |
| Paper selection | `catalog.partial`, `coverage.officialOmission`, `coverage.missing*`, `paperNote.*` | A missing cover or example can make a paper partial. Some practice sets have extra questions absent from the official download. Keep the direction of that comparison and the question numbers. |
| Furigana | `catalog.rubiHint`, `catalog.restoredHint`, `catalog.kanjiHint`, `settings.reading.displayFurigana` | The first two counts are groups of readings. The percentage counts kanji occurrences covered by original or added readings. It excludes text in images and generated examples. |
| Export | `export.confirm*`, `export.unsaved`, `export.globalHelp`, `export.paperHelp` | Restoring from settings affects only the open paper. Resetting to the website default also replaces the saved starting prompt for all papers. |
| Marking | `settings.marking.number` | The number identifies the selected answer option. |
| Accessibility | `reader.zoomValue*`, `settings.reading.autoValue`, `settings.reading.fitWidthValue`, `reader.printed*` | Try 125 for `{percent}` and A4 for `{layout}`. Check that the percentage is spoken once. Keep the image descriptions neutral. |

## Wording to keep consistent

On review pages, a settled question is decided for practice. Keep delegated verification separate from the owner’s own decision and from accepting a Codex recommendation. “Open” includes provisional fixes. Preserve both count placeholders when translating `caseReview.count`.

| English | Japanese | Indonesian | Vietnamese | Simplified Chinese | Traditional Chinese | Arabic |
| --- | --- | --- | --- | --- | --- | --- |
| Grade now | 今すぐ採点 | Nilai sekarang | Chấm điểm ngay | 立即评分 | 立即評分 | صحّح الآن |
| Clear answers | 解答を消去 | Hapus jawaban | Xóa câu trả lời | 清除答案 | 清除答案 | مسح الإجابات |
| Export to LLM | LLM用に書き出す | Ekspor ke LLM | Xuất sang LLM | 导出给 LLM | 匯出給 LLM | تصدير إلى نموذج لغوي |
| Official sample | 公式問題例 | Contoh resmi | Đề mẫu chính thức | 官方样题 | 官方樣題 | نموذج رسمي |
| Principal source | 参照資料 | Acuan utama | Nguồn đối chiếu chính | 主要参照来源 | 主要參照來源 | المرجع الأساسي |

A principal source is the document selected for comparison. Its selection alone does not establish authenticity. The uncertainty index helps order practice papers. It does not measure difficulty or error rate.

If you review the new workbook tooltip (`catalog.officialMirrorHint`), keep its informal tone and the promise that the link will point back to the JLPT site. Figure-specific accessibility descriptions are [tracked separately](README.md#per-paper-accessibility-work).
