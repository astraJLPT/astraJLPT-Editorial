"""Replay a new unit's typed edit ledger and check its public snapshots and raw sources.

Run from any directory with the unit names as arguments. The source tree is
optional outside the original audit workstation. Pass --sources to check the
sitting evidence and --rejected-sources to check the separate originals.
"""
import argparse
import hashlib
import json
import re
from copy import deepcopy
from pathlib import Path

EDITORIAL = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def records(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def check(condition, message):
    if not condition:
        raise ValueError(message)


def index(sections):
    entries = [item for section in sections for item in [section, *section["items"]]]
    result = {item["id"]: item for item in entries}
    check(len(result) == len(entries), "Duplicate section or item identity")
    return result


def parts(pointer):
    check(pointer.startswith("/"), f"Expected relative JSON Pointer, found {pointer!r}")
    return [key.replace("~1", "/").replace("~0", "~") for key in pointer[1:].split("/")]


def field_parent(entry, pointer):
    keys = parts(pointer)
    for key in keys[:-1]:
        entry = entry[int(key)] if isinstance(entry, list) else entry[key]
    return entry, int(keys[-1]) if isinstance(entry, list) else keys[-1]


def field(entry, pointer):
    parent, key = field_parent(entry, pointer)
    return parent[key] if isinstance(parent, list) else parent.get(key)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def scored(items):
    return {k: q for k, q in items.items() if "stem" in q and q.get("type") != "example"}


def check_sequences(unit, inventory, sequences):
    """Older single sequences retain their global sort and uniqueness check."""
    manual = [r for r in inventory if "manual_number" in r]
    actual = [r["manual_number"] for r in manual]
    if sequences is None:
        check(actual == sorted(set(actual)), f"{unit} manual image order")
        return
    expected = [(name, n) for name, size in sequences.items() for n in range(1, size + 1)]
    check(expected and all(type(n) is int for n in actual)
          and [(r.get("source_set"), r["manual_number"]) for r in manual] == expected,
          f"{unit} manual sequence order or coverage")
    for row in manual:
        path = Path(row["path"])
        check(path.parent.name == row["source_set"] and path.stem.split("_")[0] == str(row["manual_number"]),
              f"{unit} manual number does not match source")


def image_members(unit, members, inventory):
    for get in (lambda m: m["witness_id"], lambda m: m["principal"]["path"],
                lambda m: m["principal"]["sha256"]):
        check(len({get(m) for m in members}) == len(members), f"{unit} ambiguous member")
    for member in members:
        principal = member["principal"]
        matches = [r for r in inventory if r.get("path") == principal["path"]]
        check(len(matches) == 1 and matches[0]["sha256"] == principal["sha256"]
              and matches[0].get("witness_id") == member["witness_id"]
              and member["written_body_physical_pages"] == [] and member["locator"].strip()
              and matches[0]["locator"] == member["locator"], f"{unit} unbound native member")
    return {m["witness_id"]: m for m in members}


def check_principal(row, principal_hash, members, pages):
    p = row["principal"]
    label = row["difference_id"]
    check(p.get("locator", "").strip(), f"{label} missing locator")
    if members:
        member = members.get(p.get("witness_id"))
        check(member and p["physical_pages"] == [] and p.get("path") == member["principal"]["path"]
              and p["sha256"] == member["principal"]["sha256"]
              and p["locator"] == member["regions"].get(row["item_id"]), f"{label} uncovered native region")
    else:
        check(p["sha256"] == principal_hash and p["physical_pages"]
              and all(type(n) is int and n > 0 and n in pages for n in p["physical_pages"]),
              f"{label} missing or out-of-scope PDF page")


def review_projection_digest(doc):
    allowed = ("id", "type", "content", "stem", "options")
    projected = [
        {"heading": section["heading"], "items": [
            {k: item[k] for k in allowed if k in item}
            for item in section["items"] if item.get("type") != "example"
        ]}
        for section in doc["sections"]
    ]
    return hashlib.sha256(canonical(projected).encode("utf-8")).hexdigest()


def before_underline_edits(doc, ledger, receipt):
    """Recover exactly the markup seen by a prior reviewer, using only named underline edits."""
    unit = doc["unit"]
    check(review_projection_digest(doc) == receipt["current_projection_sha256"],
          f"{unit} changed post-review projection")
    edits = receipt["edit_ids"]
    rows = [r for r in ledger if r.get("edit_id") in edits]
    check(edits and len(set(edits)) == len(edits) and [r["edit_id"] for r in rows] == edits,
          f"{unit} missing or reordered post-review edits")
    original = deepcopy(doc)
    items = index(original["sections"])
    for row in reversed(rows):
        key, ptr = row["item_id"], row["field"]
        before, after = row["before"], row["after"]
        check(row["unit"] == unit and key in items and ptr in ("/content", "/stem")
              and not row.get("target_area") and field(items[key], ptr) == after
              and all(isinstance(v, dict) and set(v) == {"html"} and isinstance(v["html"], str)
                      for v in (before, after))
              and before != after
              and re.sub("</?u>", "", before["html"]) == re.sub("</?u>", "", after["html"]),
              f"{unit} invalid post-review underline edit {row['edit_id']}")
        items[key][ptr[1:]] = before
    return original


def verify_blind_review(doc, review, ledger=(), underlines=None):
    """Verify the sealed question input and compare the answers with today's scored items."""
    unit = doc["unit"]
    original = doc if underlines is None else before_underline_edits(doc, ledger, underlines)
    check(review["unit"] == unit and review_projection_digest(original) == review["input_canonical_sha256"],
          f"{unit} stale blind review input")
    questions = scored(index(doc["sections"]))
    results = {r["item_id"]: r for r in review["results"]}
    check(len(results) == len(review["results"]) == review["questions"] and results.keys() == questions.keys(),
          f"{unit} blind review coverage")
    for k, result in results.items():
        check(result["choice"] in (1, 2, 3, 4) and result["reason"].strip(), f"{unit} blind answer {k}")
    conflicts = [k for k, q in questions.items() if q["key"] != results[k]["choice"]]
    check(conflicts == review["reviewer_disagreements"] and len(results) - len(conflicts) == review["matches"],
          f"{unit} blind answer comparison")
    stars = [k for k, q in questions.items() if "star" in q]
    for k in stars:
        check(sorted(results[k]["order"]) == [1, 2, 3, 4]
              and results[k]["order"][questions[k]["star"]["star_position"] - 1] == results[k]["choice"],
              f"{unit} blind STAR selection {k}")
    matches = sum(results[k]["order"] == questions[k]["star"]["order"] for k in stars)
    check(len(stars) == review["star_orders_checked"] and matches == review["star_orders_matching"],
          f"{unit} blind STAR comparison")


def verify_image_reviews(doc, baseline, members, path):
    """Keep blind language judgments separate from the solved image's mark."""
    review = read(path)
    neutral = path.parent / review["input_file"]
    check(sha(neutral) == review["input_sha256"] and read(neutral) == review["input"], "Blind STAR input")
    worked = {r["scored_projection"]: r for r in baseline["source_inventory"] if "worked_order" in r}
    stars = {k: q for k, q in scored(index(doc["sections"])).items() if "star" in q}
    check(list(stars) == review["item_order"] == list(worked), "Worked STAR coverage")
    for i, ((k, q), (sentence, options)) in enumerate(zip(stars.items(), review["input"], strict=True)):
        row, star = worked[k], q["star"]
        position = row["marked_constituent"]
        slots = " ".join("★" if j == position else "_" for j in range(1, 5))
        check(sentence.replace("＿＿　＿＿　＿＿　＿＿", f" {slots} ") == q["stem"] and options == q["options"],
              f"Changed blind wording {k}")
        check(star["star_position"] == position and row["worked_order"][position - 1] == q["key"],
              f"Worked selection {k}")
        for evidence in star["position_evidence"]:
            match, = [m for m in members.values() if m["principal"]["path"] == evidence["source_path"]]
            check(match["principal"]["sha256"] == evidence["source_sha256"]
                  and match["regions"][k] == evidence["locator"]
                  and evidence["position_scope"] == "worked_constituent"
                  and evidence["observed_position"] == position, f"Unbound worked position {k}")
        initial = [a for a in star["order_evidence"] if a.get("stage") == "initial"]
        check(len(initial) == len(review["initial"]) >= 2
              and {a["reviewer"] for a in initial} == review["initial"].keys(), f"Blind STAR reviewers {k}")
        for a in initial:
            actual = review["initial"][a["reviewer"]][i]
            check(a["record_sha256"] == sha(path) and a["basis"] == actual["basis"]
                  and a["reviewed_order"] == actual["order"], f"Blind STAR judgment {k}")


def source_member(row, namespace):
    parts = re.split(r"[/\\]", row["path"])
    check(parts[0] == namespace and len(parts) > 1 and
          all(part not in ("", ".", "..") and ":" not in part for part in parts),
          f"Invalid {namespace} path: {row['path']}")
    return Path(*parts[1:])


def check_bytes(root, row, namespace):
    path = root / source_member(row, namespace)
    check(path.resolve().is_relative_to(root.resolve()) and path.is_file()
          and path.stat().st_size == row.get("bytes", path.stat().st_size)
          and sha(path) == row["sha256"], f"Raw source mismatch: {path}")


def check_sources(unit, source_index, source_root, rejected_root):
    """Keep the numbered mock sequences and their hashes out of principal lookup."""
    active = source_index["sources"]
    paths = [source_member(row, "src") for row in active]
    check(len(set(paths)) == len(paths), f"{unit} duplicate source path")
    rejected = source_index.get("rejected_sources")
    if rejected is not None:
        records = rejected["files"]
        excluded = [source_member(row, "src_slop_trash") for row in records]
        check(len(set(excluded)) == len(records) == rejected["count"] > 0,
              f"{unit} incomplete or repeated rejection record")
        check({r["sha256"] for r in records}.isdisjoint(r["sha256"] for r in active),
              f"{unit} rejected material in the active inventory")
        check(not any("manual_number" in row for row in active),
              f"{unit} rejected sequence in sitting evidence")
        check_sequences(unit, records, rejected["manual_sequences"])
        if rejected_root:
            check_bytes(rejected_root, rejected["migration"], "src_slop_trash")
            for row in records:
                check_bytes(rejected_root, row, "src_slop_trash")
    else:
        check_sequences(unit, active, source_index.get("manual_sequences"))
    if source_root:
        for row in active:
            check_bytes(source_root, row, "src")


def verify(unit, source_root, rejected_root=None):
    check(re.fullmatch(r"N[1-5]_(?:07|12)_\d{4}", unit), f"Invalid unit {unit}")
    public = EDITORIAL / unit[:2] / unit
    private = EDITORIAL / "private" / unit[:2] / unit
    doc = read(public / f"editorial_{unit}.json")
    baseline_path, = private.rglob(f"principal_baseline_{unit}.json")
    baseline = read(baseline_path)
    ledger = records(private / f"fixlog_{unit}.jsonl")
    cases = records(public / f"unresolved_cases_{unit}.jsonl")
    differences = records(public / f"principal_differences_{unit}.jsonl")
    source_index = read(private / f"index_{unit}.json")
    inventory = source_index["sources"]
    if source_index.get("blind_key_review"):
        review_path = private / source_index["blind_key_review"]
        review = read(review_path)
        verify_blind_review(doc, review, ledger, source_index.get("post_review_underlines"))
        if "worked_orders_matching" in review:
            check(sha(review_path.parent / review["input"]) == review["input_canonical_sha256"],
                  f"{unit} unbound question file")
            worked = {r["scored_projection"]: r for r in baseline["source_inventory"] if "worked_order" in r}
            matches = sum(r["order"] == worked[r["item_id"]]["worked_order"]
                          for r in review["results"] if r["item_id"] in worked)
            check(matches == review["worked_orders_matching"] == len(worked), f"{unit} worked STAR orders")
    witness = doc["provenance"]["source_witness"]
    principal_hash = witness["source_sha256"]
    check(principal_hash == baseline["principal"]["sha256"], f"{unit} baseline source")
    check(doc["unit"] == baseline["unit"] == unit, f"{unit} document identities")
    members = {}
    if witness.get("source_set_members"):
        manifest_path = private / f"principal_source_set_{unit}.json"
        manifest = read(manifest_path)
        check(manifest["unit"] == unit and manifest["members"] == witness["source_set_members"]
              and witness["source_path"] == manifest_path.relative_to(EDITORIAL.parent).as_posix()
              and principal_hash == sha(manifest_path) and not witness["written_physical_pages"],
              f"{unit} changed source manifest")
        check(source_index["baseline_sha256"] == sha(baseline_path), f"{unit} changed baseline")
        members = image_members(unit, manifest["members"], inventory)
        for name, digest in source_index["audit_files"].items():
            check(sha(private / name) == digest, f"{unit} changed audit record {name}")
        verify_image_reviews(doc, baseline, members, private / source_index["blind_star_review"])
    check_sources(unit, source_index, source_root, rejected_root)
    replay = deepcopy(baseline["sections"])
    previous = index(replay)
    current = index(doc["sections"])
    layout_rows = [r for r in ledger if r.get("target_area") == "layout"]
    # Each group of layout targets is bound to its own pre-edit snapshot.
    layout_replay, layout_hashes, snapshots = {}, {}, {}
    for name in sorted({r.get("layout_baseline", "witness") for r in layout_rows}):
        check(name in ("witness", "supplement"), f"{unit} unknown layout baseline")
        path = private / "audit_work" / f"layout_before_{name}_{unit}.json"
        snapshot = read(path)
        check(snapshot["unit"] == unit, f"{unit} layout baseline identity")
        check(not layout_replay.keys() & snapshot["targets"].keys(), f"{unit} repeated layout targets")
        digest = sha(path)
        snapshots[digest] = snapshot
        layout_replay.update(snapshot["targets"])
        layout_hashes.update(dict.fromkeys(snapshot["targets"], digest))
    # The December frame entries precede the first override snapshot.
    frame = "/render_overrides/content_frames/vocab-b001"
    override_values = {}
    case_ids = {case["case_id"] for case in cases}
    check(len(case_ids) == len(cases), f"{unit} duplicate case IDs")
    seen = set()
    for row in ledger:
        edit_id = row.get("edit_id") or row["id"]
        check(edit_id not in seen and row["unit"] == unit, f"{unit} invalid edit ID {edit_id}")
        seen.add(edit_id)
        k, ptr = row["item_id"], row["field"]
        area = row.get("target_area")
        layout_edit = area == "layout"
        if layout_edit:
            check(row["layout_baseline_sha256"] == layout_hashes[k], f"{edit_id} layout baseline")
            target = layout_replay[k]
        elif area == "render_overrides":
            check(ptr.startswith("/render_overrides/") and k in parts(ptr), f"{edit_id} override target")
            digest = row.get("layout_baseline_sha256")
            if digest:
                check(digest in snapshots, f"{edit_id} unknown override baseline")
                baseline_value = field(snapshots[digest], ptr)
            else:
                check(ptr == frame, f"{edit_id} missing override baseline")
                baseline_value = "none"
            before = override_values.get(ptr, baseline_value)
            check(canonical(before) == canonical(row["before"]), f"{edit_id} prior override {ptr}")
            override_values[ptr] = row["after"]
            target = None
        elif ptr == "" and row["before"] is None:
            section = previous[row["section_id"]]
            check(k not in previous and row["after"]["id"] == k, f"{edit_id} item creation")
            ids = [item["id"] for item in section["items"]]
            previous[k] = deepcopy(row["after"])
            section["items"].insert(ids.index(row["insert_before"]), previous[k])
            target = None
        else:
            target = previous[k]
        if target is not None:
            check(canonical(field(target, ptr)) == canonical(row["before"]), f"{edit_id} prior typed value {k}{ptr}")
            parent, key = field_parent(target, ptr)
            if layout_edit and row["after"] is None:
                del parent[key]
            else:
                parent[key] = deepcopy(row["after"])
        check(row["evidence"] and row["reason"] and row["confidence"] and row["authorization"], edit_id)
        if row.get("baseline_sha256"):
            check(row["baseline_sha256"] == sha(baseline_path), f"{edit_id} baseline binding")
        references = set(row.get("linked_case_ids", []))
        if row.get("case_id"):
            references.add(row["case_id"])
        check(references <= case_ids, f"{edit_id} unknown case")
        if row["confidence"] == "medium":
            check(references, f"{edit_id} missing medium-confidence case")
    for ptr, value in override_values.items():
        check(canonical(value) == canonical(field(doc, ptr)), f"{unit} override replay {ptr}")
    if layout_rows:
        layout_current = {**doc["layout"]["items"], **doc["layout"]["sections"]}
        for k, projected in layout_replay.items():
            check(canonical(projected) == canonical(layout_current[k]), f"{unit} layout replay {k}")
    # A STAR's separately supplied review metadata is optional in the edit
    # stream. Its full content and source-placement bindings are checked by
    # the release schema validator. No other field is removed from equality.
    final_compare = deepcopy(doc["sections"])
    for entry in index(final_compare).values():
        if "star" in entry and "star" not in previous[entry["id"]]:
            del entry["star"]
    check(canonical(replay) == canonical(final_compare), f"{unit} replay differs from final content or order")
    for row in [*cases, *differences]:
        k, ptr = row["item_id"], row["field"]
        value = None if k is None else field(current[k], ptr) if ptr else current[k]
        check(row["unit"] == unit and canonical(value) == canonical(row["current_value"]), f"{unit} stale snapshot {k}{ptr}")
    for case in cases:
        check(case["alternatives"] and case["evidence"] and case["resolution_attempts"], case["case_id"])
        check(case["status"] == "resolved" or case["remaining_uncertainty"], case["case_id"])
        check(case["status"] != "provisional_fix" or "before" in case, case["case_id"])
    diff_ids = {row["difference_id"] for row in differences}
    check(len(diff_ids) == len(differences), f"{unit} duplicate difference IDs")
    pages = set()
    if not members:
        # The inspected PDF includes the cover, outside the body page range.
        pdf, = [r for r in inventory if r.get("sha256") == principal_hash and r["path"] == witness["source_path"]]
        page_map = pdf["page_map"]
        pages = set(map(int, page_map)) if isinstance(page_map, dict) else {r["physical_page"] for r in page_map}
        check(pages <= set(range(1, pdf["physical_pages"] + 1)), f"{unit} invalid PDF inventory")
    for row in differences:
        p = row["principal"]
        check_principal(row, principal_hash, members, pages)
        check(p["reading_status"] != "unreadable" or p["reading"] is None, row["difference_id"])
        check(set(row["linked_case_ids"]) <= case_ids, row["difference_id"])
    questions = list(scored(current).values())
    for q in questions:
        check(len(q["options"]) == 4 and q["key"] in (1, 2, 3, 4), q["id"])
    return {"unit": unit, "questions": len(questions), "edits": len(ledger), "cases": len(cases),
            "differences": len(differences), "baseline_sha256": sha(baseline_path),
            "fixlog_sha256": sha(private / f"fixlog_{unit}.jsonl")}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("unit", nargs="+")
    parser.add_argument("--sources", type=Path, help="Active src directory")
    parser.add_argument("--rejected-sources", type=Path, help="Optional src_slop_trash directory")
    args = parser.parse_args()
    for name in args.unit:
        print(json.dumps(verify(name, args.sources, args.rejected_sources), ensure_ascii=False))

