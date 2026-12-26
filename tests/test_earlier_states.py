"""An exact link to a record keeps opening after the record has changed."""

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import earlier_states  # noqa: E402
import sync_aether as corpus  # noqa: E402


class Notes(unittest.TestCase):
    def setUp(self):
        self.objects = {}

    def store(self, value):
        key = corpus.packed(value)[0]
        self.objects[key] = value
        return key

    def collection(self, previous, note=True, file=None, **papers):
        """One collection: the statement of each record of each paper, two records to a part. A new statement comes with a new file."""
        groups = []
        for slug, records in papers.items():
            rows = [dict(suffix=s, title=text[:20], fields={"statement": text}, blob=file or text, path=slug + s) for s, text in sorted(records.items())]
            pages = [rows[i : i + 2] for i in range(0, len(rows), 2)]
            groups.append(dict(slug=slug, identity=slug, family="Papers", parts=[[p[-1]["suffix"], self.store(p), len(p)] for p in pages]))
        manifest = dict(groups=groups, previous=previous)
        if note:
            earlier_states.note(manifest, self.objects.__getitem__, self.store)
        return self.store(manifest)

    def states(self, snapshot, paper, record):
        """What the notes of a collection lead to for one record, the newest first."""
        m = self.objects[snapshot]
        group = next(g for g in [*m["groups"], *m["former"]] if g["identity"] == paper)
        found = self.objects[group["earlier"]].get(record, []) if group.get("earlier") else []
        for part, held, *_ in found:
            self.assertIn(part, [p[1] for g in self.objects[held]["groups"] for p in g["parts"]], "the collection named holds that part")
        return [("same: " if same else "") + next(r["fields"]["statement"] for r in self.objects[part] if r["suffix"] == record) for part, _, *same in found]

    def test_a_changed_record_is_noted_once_and_the_notes_are_carried_on(self):
        first = self.collection(None, a={"1": "One.", "2": "Two.", "3": "Three."}, b={"1": "Other."})
        second = self.collection(first, a={"1": "One.", "2": "Two, reworded.", "3": "Three."}, b={"1": "Other."})
        self.assertEqual([self.states(second, "a", r) for r in "123"], [[], ["Two."], []])
        self.assertNotIn("earlier", self.objects[second]["groups"][1], "nothing in this paper has changed")
        # A new record moves the others to other parts. That changes none of them.
        third = self.collection(second, a={"0": "Zero.", "1": "One.", "2": "Two, reworded.", "3": "Three."}, b={"1": "Other."})
        self.assertEqual([self.states(third, "a", r) for r in "0123"], [[], [], ["Two."], []])
        fourth = self.collection(third, a={"0": "Zero.", "1": "One.", "2": "Two, once more.", "3": "Three."}, b={"1": "Other."})
        self.assertEqual(self.states(fourth, "a", "2"), ["Two, reworded.", "Two."])

    def test_a_record_that_is_only_set_out_differently_says_the_same(self):
        first = self.collection(None, file="f", a={"1": "One, a remark."})
        second = self.collection(first, file="f", a={"1": "One. A remark."})
        third = self.collection(second, file="f", a={"1": "One (a remark)."})
        self.assertEqual(self.states(third, "a", "1"), ["same: One. A remark.", "same: One, a remark."])
        # Once the file has changed, none of the earlier states says what the record says now.
        fourth = self.collection(third, file="g", a={"1": "Two."})
        self.assertEqual(self.states(fourth, "a", "1"), ["One (a remark).", "One. A remark.", "One, a remark."])
        says = lambda **row: earlier_states.state(dict(suffix="1", title="Two.", path="a1", **row))[1]
        self.assertNotEqual(says(blob="g", fields={"statement": "Two."}), says(blob="g", fields={"statement": "Two.", "withdrawal": "The paper does not say this."}), "a withdrawal changes what a record says")

    def test_a_corrected_report_and_a_table_with_other_values_have_changed(self):
        for kind, before, after in (
            ("error", {"result": "Theorem 1", "outcome": "fails", "truth": "The theorem is false."}, {"result": "Theorem 1", "outcome": "condition", "truth": "It holds for n > 1."}),
            ("claim", {"statement": "Table 1 reports 3 values."}, {"statement": "Table 1 reports 4 values."}),
        ):
            # These records have no file, so the fields are all there is to go by.
            row = dict(key="x", suffix="1", kind=kind, title="Theorem 1 is false.", fields=before)
            self.assertEqual(earlier_states.state(row)[1], earlier_states.state({**row, "title": "Theorem 1"})[1])
            self.assertNotEqual(earlier_states.state(row)[1], earlier_states.state({**row, "fields": after})[1], kind)

    def test_a_record_and_a_paper_that_are_gone_are_noted(self):
        first = self.collection(None, a={"1": "One.", "2": "Two."}, b={"1": "Other."})
        second = self.collection(first, a={"1": "One."})
        self.assertEqual((self.states(second, "a", "2"), self.states(second, "b", "1")), (["Two."], ["Other."]))
        self.assertEqual([(g["slug"], g["family"]) for g in self.objects[second]["former"]], [("b", "Papers")])
        third = self.collection(second, a={"1": "One."})
        self.assertEqual(self.states(third, "b", "1"), ["Other."], "it is still known that the paper was there")
        fourth = self.collection(third, a={"1": "One."}, b={"1": "Read again."})
        self.assertEqual((self.states(fourth, "b", "1"), self.objects[fourth]["former"]), (["Other."], []))

    def test_the_first_notes_go_back_to_the_first_collection_of_papers(self):
        mixed = self.collection(None, note=False, a={"1": "Zero."})
        self.objects[mixed]["groups"].append(dict(slug="x", identity="x", family="Research", parts=[]))
        first = self.collection(mixed, note=False, a={"1": "One."})
        second = self.collection(first, note=False, a={"1": "One, reworded."})
        third = self.collection(second, a={"1": "One, once more."})
        self.assertEqual(self.states(third, "a", "1"), ["One, reworded.", "One."])


if __name__ == "__main__":
    unittest.main()
