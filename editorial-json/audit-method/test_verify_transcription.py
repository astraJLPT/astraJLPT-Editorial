"""Regression tests for the December written-audit receipts."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import verify_transcription as audit


class UnderlineReviewChecks(unittest.TestCase):
    def setUp(self):
        unit = "N2_12_2026"
        root = audit.EDITORIAL
        private = root / "private/N2" / unit
        self.doc = audit.read(root / "N2" / unit / f"editorial_{unit}.json")
        self.ledger = audit.records(private / f"fixlog_{unit}.jsonl")
        source = audit.read(private / f"index_{unit}.json")
        self.review = audit.read(private / source["blind_key_review"])
        self.receipt = source["post_review_underlines"]

    def verify(self):
        audit.verify_blind_review(self.doc, self.review, self.ledger, self.receipt)

    def test_exact_old_and_new_projections(self):
        original = deepcopy(self.doc)
        self.verify()
        self.assertEqual(original, self.doc)
        with self.assertRaisesRegex(ValueError, "stale blind review input"):
            audit.verify_blind_review(self.doc, self.review)
        self.receipt["edit_ids"].reverse()
        with self.assertRaisesRegex(ValueError, "reordered"):
            self.verify()

    def test_reject_wording_even_with_new_digest(self):
        row = next(r for r in self.ledger if r.get("edit_id") == self.receipt["edit_ids"][0])
        stem = audit.index(self.doc["sections"])[row["item_id"]]["stem"]
        stem["html"] = stem["html"].replace("池田", "田中")
        row["after"] = deepcopy(stem)
        self.receipt["current_projection_sha256"] = audit.review_projection_digest(self.doc)
        with self.assertRaisesRegex(ValueError, "invalid post-review underline edit"):
            self.verify()

    def test_reject_unlisted_markup_and_changed_grade(self):
        target = audit.index(self.doc["sections"])["vocab-q023"]
        saved = target["stem"]["html"]
        target["stem"]["html"] = saved.replace("した</u>", "</u>した")
        with self.assertRaisesRegex(ValueError, "changed post-review projection"):
            self.verify()
        target["stem"]["html"] = saved
        target["key"] = 2
        with self.assertRaisesRegex(ValueError, "blind answer comparison"):
            self.verify()


class SourceChecks(unittest.TestCase):
    unit = "N3_12_2026"

    def setUp(self):
        directory = Path(__file__).resolve().parents[1]
        private = directory / "private/N3" / self.unit
        public = directory / "N3" / self.unit
        self.source = audit.read(private / f"index_{self.unit}.json")
        self.manifest = audit.read(private / f"principal_source_set_{self.unit}.json")
        self.difference = audit.records(public / f"principal_differences_{self.unit}.jsonl")[2]
        self.members = audit.image_members(self.unit, self.manifest["members"], self.source["sources"])

    def test_exact_native_citation(self):
        row = self.difference
        aggregate = self.source["principal"]["sha256"]
        audit.check_principal(row, aggregate, self.members, [])
        for key, value in (("locator", ""), ("locator", "other row"), ("physical_pages", [6]),
                           ("sha256", aggregate), ("witness_id", "hv07"), ("path", "unknown")):
            with self.subTest(field=key, value=value), self.assertRaises(ValueError):
                changed = deepcopy(row)
                changed["principal"][key] = value
                audit.check_principal(changed, aggregate, self.members, [])

    def test_repeated_or_unbound_members(self):
        members, inventory = self.manifest["members"], self.source["sources"]
        with self.assertRaises(ValueError):
            audit.image_members(self.unit, members + members[:1], inventory)
        members[0]["principal"]["sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            audit.image_members(self.unit, members, inventory)

    def test_restarting_sequence(self):
        rejected = self.source["rejected_sources"]
        sequences, sources = rejected["manual_sequences"], rejected["files"]
        audit.check_sequences(self.unit, sources, sequences)
        for a, b in [(0, 1), (18, 19), (19, 20)]:
            changed = sources.copy()
            changed[a], changed[b] = changed[b], changed[a]
            with self.assertRaises(ValueError):
                audit.check_sequences(self.unit, changed, sequences)
        with self.assertRaises(ValueError):
            audit.check_sequences(self.unit, sources, None)

    def test_rejections_are_separate_and_complete(self):
        audit.check_sources(self.unit, self.source, None, None)
        self.assertEqual(len(self.source["sources"]), 181)
        self.assertEqual(len(self.source["rejected_sources"]["files"]), 51)
        for change in ("missing", "duplicate", "contamination", "wrong_root"):
            source = deepcopy(self.source)
            rows = source["rejected_sources"]["files"]
            if change == "missing":
                rows.pop()
            elif change == "duplicate":
                rows[-1] = rows[-2]
            elif change == "contamination":
                source["sources"][0]["sha256"] = rows[-1]["sha256"]
            else:
                source["sources"][0]["path"] = rows[-1]["path"]
            with self.subTest(change=change), self.assertRaises(ValueError):
                audit.check_sources(self.unit, source, None, None)

    def test_separate_roots_and_byte_checks(self):
        with TemporaryDirectory() as folder:
            active, excluded = Path(folder) / "src", Path(folder) / "src_slop_trash"
            original = excluded / "set/1.jpg"
            original.parent.mkdir(parents=True)
            active.mkdir()
            original.write_bytes(b"original")
            (active / "1.jpg").write_bytes(b"retained")
            (excluded / "migration.json").write_bytes(b"{}")

            def bind(path):
                return dict(path=path.relative_to(folder).as_posix(), bytes=path.stat().st_size,
                            sha256=audit.sha(path))

            rejected = dict(count=1, manual_sequences={"set": 1}, migration=bind(excluded / "migration.json"),
                            files=[dict(**bind(original), source_set="set", manual_number=1)])
            index = dict(sources=[bind(active / "1.jpg")], rejected_sources=rejected)
            audit.check_sources(self.unit, index, active, excluded)
            original.write_bytes(b"modified")
            audit.check_sources(self.unit, index, active, None)
            with self.assertRaises(ValueError):
                audit.check_sources(self.unit, index, active, excluded)
            with self.assertRaises(ValueError):
                audit.check_sources(self.unit, index, excluded, active)

    def test_reject_escaped_or_misclassified_paths(self):
        for path in ("src/../1.jpg", "src//1.jpg", "src/C:/1.jpg", "src_slop_trash/1.jpg"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                audit.source_member({"path": path}, "src")

    def test_pdf_requires_covered_pages(self):
        for pages in ([], [0], [3], [True]):
            row = {"difference_id": "pdf", "principal": {"sha256": "p", "locator": "item", "physical_pages": pages}}
            with self.assertRaises(ValueError):
                audit.check_principal(row, "p", {}, {1, 2})

    def test_example_excluded_from_both_review_and_count(self):
        example = {"id": "example", "type": "example", "stem": "example", "key": 2}
        question = {"id": "actual", "stem": "question", "key": 1}
        doc = {"unit": self.unit, "sections": [{"id": "s", "heading": "h", "items": [example, question]}]}
        self.assertEqual(list(audit.scored(audit.index(doc["sections"]))), ["actual"])
        payload = [{"heading": "h", "items": [{"id": "actual", "stem": "question"}]}]
        audit.verify_blind_review(doc, dict(unit=self.unit, questions=1, matches=1, reviewer_disagreements=[],
            input_canonical_sha256=audit.hashlib.sha256(audit.canonical(payload).encode()).hexdigest(),
            results=[dict(item_id="actual", choice=1, reason="test")], star_orders_checked=0, star_orders_matching=0))
