# Editorial and review records — adapted contract

This adapts `preprocess/editorial_contract.md` to the released v4 layout. The earlier audit used older schema versions and kept its ledger beside the editorial. Here, each unit has one maintained JSONL ledger under `editorial-json/private/`; historical entries retain their original content and formats.

## Current editorial and ruby

`editorial_<unit>.json` is the authoritative v4 document. Preserve typed string/rich-HTML values, section and item order, stable IDs, options, keys, explanations, and semantic formatting. Keep deliberate distractors. New recovered content needs evidence, unused IDs, explicit placement, and uncertainty where appropriate; missing content must not be replaced by invented inventory.

Source ruby belongs in the editorial. Project-added ruby belongs in `ruby_<unit>.json`, bound to exact fields/spans and the accepted release. Never fold inferred annotations into source testimony. The compositor checks hashes, overlapping spans, protected tasks, and unchanged underlying text. The [modern](../../pdf-render/schema/editorial.schema.json) and [historical](../../pdf-render/schema/historical-1991-2009/editorial.schema.json) schemas retain separate exam-era rules.

Paths in active documents are repository-relative except the editorial-relative ruby-sidecar path. Frozen `src/`, `preprocess/`, and run paths are provenance identities. Use [unit aliases](../unit_aliases.json) and the resource map to locate packaged successors without rewriting a historical observation.

## Public cases

`unresolved_cases_<unit>.jsonl` contains one current object per stable `case_id`. Update current snapshots while preserving previous decisions in history. The filename is retained even when some rows are resolved. An empty register alone is not a completeness certificate.

| Fields | Contract |
|---|---|
| `case_id`, `unit` | Stable case identity and current canonical unit. Historical prefixes need not match a renamed unit. |
| `item_id`, `field` | Stable item/section ID and relative JSON Pointer, with zero-based array indexes. Unit-level gaps use null item and empty field. |
| `current_value` | Exact typed current value; null for a unit-level gap. |
| `status`, `confidence` | See the status rules below. Confidence concerns reconstructed content, not only source legibility. |
| `decision_basis` | `source_comparison`, `japanese_reasoning`, or `combined`. |
| `context`, `rationale` | Enough context to locate the issue and a concise evidence-based editorial justification. |
| `alternatives` | Nonempty value/assessment array including the strongest competing reading. Null can represent missing content. |
| `evidence` | Nonempty inspected evidence: recognizable source label, locator, reading, and hash or public URL. PDF pages are positive, physical, one-based pages. |
| `resolution_attempts` | Specific checks actually performed. |
| `remaining_uncertainty` | What is unproven and what could settle it; nonempty unless resolved. |
| `before` | Exact pre-edit value for `provisional_fix`; null for newly reconstructed material. |
| `review` | Public authority, owner involvement, implementation permissions, relevant dates and a concise note where known. |
| `history` | Prior decisions and superseded values or reasoning when a decision changes. An old attempt or status applies to its own time. |

### Case status and closure authority

Use `unresolved` for competing interpretations or missing content. Use `provisional_fix` when an applied correction remains open. Both statuses count as **open** and require a specific remaining uncertainty. Preserve the exact pre-edit value for a provisional repair. A **closed** case is `resolved` for this practice edition, including a decision to keep existing content. Keep the case ID, competing evidence and material historical uncertainty. New evidence can reopen it.

`confidence` is high, medium or low according to support for the reconstructed content. Evaluate it separately from status. Distinguish any linguistic confidence from historical support. `decision_basis` describes the method. The `review` object describes the people involved.

| Field in `review` | Meaning |
|---|---|
| `resolution_authority` | Required. JSON null for open cases. On a closed case use `owner_decided` for the owner's judgment, `owner_approved` for explicit acceptance of a specific Codex proposal, `delegated_verification` for a supported verification by Codex, or `undocumented` where historical authority cannot be established. |
| `owner_review` | `individual` for either personal closure, `reviewed` for limited or earlier review, `kept_open` for explicit reservations or community review, `undocumented` when individual review is unestablished. The last value makes no assertion about whether review occurred. |
| `proposed_by`, `verified_by` | Record `codex` for a known Codex proposal or delegated verification respectively. An owner-approved case requires the former and delegated verification requires the latter. |
| `implementation_approval` | Optional `batch` records permission to implement a group of changes. A batch alone cannot supply closure authority. |
| `decision_date`, `review_date`, `note` | Use ISO calendar dates when known. Explain the scope of individual review, closure or batch authorization without relying on private conversations. A retrospective review date may be later than the edit. |

An owner-reviewed provisional fix combines `provisional_fix` with `owner_review: kept_open`. A retained key can instead be `unresolved`. Do not infer consent from finishing an audit. For delegated closure, identify the decisive item-level evidence. Approval of a reference scan is page-scoped. A surviving variant, dependent reproductions or analogy with another paper may justify a practice reading while leaving the original open. Distinguish mechanical alignment and transcription errors from answer disputes requiring interpretation.

A Principal Difference is a separate current comparison. Count it independently, use `comparison_confidence`, and join only through `linked_case_ids` within its unit. A standalone difference may record `review.owner_review` as `endorsed` without asserting a case status. Retire a difference when the editorial matches the principal and keep its evidence in history. ID strings may coincide across the two registers.

Ordinary high-confidence corrections need the change ledger and any principal departure. Create a case when there is a distinct question worth retaining. For examples and limitations of retrospective attribution, see the [December review](housekeeping-review.md).

Run `python verify.py` to check authority, open uncertainty, typed snapshots, explicit links and published counts. Legacy whole-item records may retain removed layout fields or predate STAR metadata. Historical listening references sit outside the written editorial. Use `python pdf-render/web-tools/rebuild.py --reviews-only --write` to refresh metadata on unchanged items. If counts, item links or paper content changed, rebuild the affected reader with `--unit UNIT --refresh-reviews --write` first.

## Private ledger and audit notes

Each unit has one plain UTF-8 ledger at `private/<level>/<unit>/fixlog_<unit>.jsonl`. Keep the exact bytes of the original as the prefix, append one JSON object per line in a temporary file, validate the result, and replace the ledger atomically. The existing history retains its original schemas and unit spellings.

New records carry unique edit IDs, the current unit, stable targets/pointers, exact before/after values, confidence, reason, evidence and authorization. Medium-confidence changes identify their public cases. Retrospective entries must say that they were reconstructed from a saved baseline, rather than implying contemporaneous logging. Verify JSONL parsing, exact historical-prefix equality, and uniqueness of new IDs before refreshing the package bindings. The current ledger hash covers the expanded JSONL bytes. Historical evidence retains its recorded hashes.

The established `editorial_audit_v1` ledger format records granular edits. For newly created items, an empty field with `before: null` and the full item as `after` records creation. Avoid whole-section snapshots that conceal later child edits. The archived `editorial_audit.md` records coverage, unchanged disputes, exclusions, and candidate dispositions; it is not replaced by the edit ledger.

Public evidence should stand alone using source titles, hashes, pages/locators, and concise reasons. Private paths, candidate IDs alone, and internal tool chatter are not adequate public explanations. A hash binds bytes, not authenticity. Source interpretation, full coverage, and linguistic correctness still require review beyond schema and release validation.
