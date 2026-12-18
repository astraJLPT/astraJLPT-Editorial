"""Regression checks for the December queues, using only packaged data."""
import contextlib
import copy
import io
import sys
import unittest
from unittest.mock import patch

import december_2026 as d


class DecemberBindings(unittest.TestCase):
    unit = "N3_12_2026"

    def test_all_queues_match_current_written_cases(self):
        # Recheck the occurrence masks even on machines without the scoring stack.
        with patch.object(sys, "path", [str(d.PASS4), *sys.path]):
            import simulate_selection
        for unit in d.UNITS:
            with self.subTest(unit=unit):
                editorial, queue_path, _, coverage, _ = d.paths(unit)
                doc, queue = d.read(editorial), d.read(queue_path)
                fields = {f["pointer"]: f for f in d.iter_current(doc)}
                scopes = d.check_candidates(doc, queue["rows"], fields, d.case_records(editorial), simulate_selection)
                self.assertEqual(queue["editorial_case_sources"], d.case_bindings(editorial, doc) + scopes)
                self.assertEqual(d.read(coverage)["candidates"], d.binding(queue_path))

    def test_installed_n3_preserves_text_and_review_boundaries(self):
        from current_ruby import apply_current_overlay
        from release_contract import checked_owner

        editorial, queue, _, coverage, overlay = d.paths(self.unit)
        owner = checked_owner(self.unit)
        self.assertEqual(owner["release_id"], d.RELEASES[self.unit])
        doc, sidecar = d.read(editorial), d.read(overlay)
        applied = apply_current_overlay(doc, sidecar, expected_release=owner["release_id"])
        scopes = d.read(queue.with_name("rubi_scopes_" + self.unit + ".json"))
        risks = {rule["pointer"]: rule["risk_spans"] for rule in scopes["fields"]}
        before = {f["pointer"]: d.Projection(f["value"]) for f in d.iter_current(doc)}
        after = {f["pointer"]: d.Projection(f["value"]) for f in d.iter_current(applied)}
        self.assertEqual(set(before), set(after))
        self.assertEqual(len(before), 52)
        count = 0
        for ptr, original in before.items():
            self.assertFalse(original.ruby)
            self.assertEqual(after[ptr].text, original.text, ptr)
            for span in after[ptr].ruby:
                count += 1
                for a, b, _ in risks.get(ptr, ()):
                    self.assertTrue(span["end"] <= a or span["start"] >= b, (ptr, span))
        self.assertEqual(count, len(sidecar["annotations"]))
        self.assertEqual(count, d.read(coverage)["totals"]["added_groups"])
        vocabulary = [(a["owner_id"], a["field"], a["start"], a["base"]) for a in sidecar["annotations"]
                      if a["section_id"] == "vocab-s03"]
        self.assertEqual(vocabulary, [("vocab-q018", "stem", 11, "郵便局"),
                                      ("vocab-q024", "stem", 10, "作"),
                                      ("vocab-q024", "stem", 12, "方")])

    def test_controls_are_read_only(self):
        for action in ("generate", "install", "rebind-admin"):
            for control in d.CONTROLS[self.unit]:
                with self.subTest(action=action, control=control), patch.object(sys, "argv", ["runner", action, control]):
                    with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as exc:
                        d.main()
                    self.assertEqual(exc.exception.code, 2)

    def test_replay_binds_release_and_control(self):
        def receipt(owner):
            return {"owner": owner, "ranked": d.binding(d.PASS4 / "ranked-v6" / (owner + ".jsonl.gz"))}
        source = {"unit": self.unit, "release": d.RELEASES[self.unit],
                  "generation_parity": {**receipt("N3_07_2026"), "supplementary_controls": [receipt("N3_07_2024")]}}
        editorial = {"unit": self.unit, "provenance": {"ruby_overlay": {
            "path": "ruby_N3_12_2026.json", "release_id": source["release"]}}}
        d.check_queue_binding(self.unit, editorial, source)
        self.assertNotEqual(source["release"], d.RELEASES["N2_12_2026"])
        for change in ("release", "ranked", "owner"):
            modified = copy.deepcopy(source)
            if change == "release":
                modified["release"] = d.RELEASES["N2_12_2026"]
            elif change == "ranked":
                modified["generation_parity"]["ranked"]["sha256"] = "0" * 64
            else:
                modified["generation_parity"]["supplementary_controls"][0]["owner"] = "N2_07_2026"
            with self.subTest(change=change):
                with self.assertRaises(AssertionError):
                    d.check_queue_binding(self.unit, editorial, modified)

    def test_case_scope_must_be_exact_and_unique(self):
        unit = "N2_12_2026"
        editorial, queue, *_ = d.paths(unit)
        scopes = d.read(queue.with_name("rubi_scopes_" + unit + ".json"))
        cases = d.case_records(editorial)
        fields = {f["pointer"]: (f, d.Projection(f["value"]), 0) for f in d.iter_current(d.read(editorial))}
        d.occurrence_scopes(unit, fields, cases)
        for change in ("repeat", "literal", "field", "case", "release"):
            modified = copy.deepcopy(scopes)
            rule = modified["fields"][0]
            if change == "repeat":
                modified["fields"].append(rule)
            elif change == "literal":
                rule["risk_spans"][0][2] += "字"
            elif change == "field":
                rule["field_sha256"] = "0" * 64
            elif change == "case":
                rule["cases"][next(iter(rule["cases"]))] = "0" * 64
            else:
                modified["release"] = d.RELEASES[self.unit]
            with self.subTest(change=change), patch.object(d, "read", return_value=modified):
                with self.assertRaises(AssertionError):
                    d.occurrence_scopes(unit, fields, cases)


if __name__ == "__main__":
    unittest.main()
