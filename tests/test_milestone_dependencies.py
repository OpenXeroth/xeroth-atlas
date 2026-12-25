import copy
import json
import sqlite3
import unittest
from atlas.milestone_dependencies import FREED, verify_prerequisites


class MilestonePrerequisites(unittest.TestCase):
    def test_restore_rechecks_earlier_acceptance_and_signed_links(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("CREATE TABLE revisions(id,revision,kind,body,seq); CREATE TABLE relations(id,revision,target,consumed,type,role)")
        def record(id, ver, kind, content, seq):
            db.execute("INSERT INTO revisions VALUES(?,?,?,?,?)", (id, ver, kind, json.dumps({"content":content}), seq))
        record("question","a","question",{"mission":{"milestones":[{"id":"m1"},{"id":"m2","depends_on":["m1"]}]}},1)
        record("reading","b","investigation",{"milestone":{"id":"m1"}},2)
        record("review","c","review_decision",{"target":{"id":"reading","revision":"b"},"referee_round":{"verdict":"accept"}},2)
        db.execute("INSERT INTO relations VALUES('reading','b','question','a','explores','revision investigated')")
        content = {"milestone":{"id":"m2","prerequisites":[{"id":"reading","revision":"b","milestone":"m1"}],
                                "pack":{"body":{"prerequisite_policy":"accepted_revision","target":{"id":"question","revision":"a"},"depends_on":["m1"]}}},
                   "relations":[{"id":"reading","revision":"b","type":"requires","role":"accepted completion of prerequisite m1"}]}
        verify_prerequisites(db, content)
        for changed in ("relation", "omission", "substitution"):
            with self.subTest(changed=changed):
                wrong = copy.deepcopy(content)
                if changed == "relation":
                    wrong["relations"][0]["revision"] = "other"
                elif changed == "omission":
                    del wrong["milestone"]["prerequisites"]
                    wrong["relations"] = []
                else:
                    wrong["milestone"]["prerequisites"][0]["revision"] = "other"
                    wrong["relations"][0]["revision"] = "other"
                with self.assertRaises(ValueError):
                    verify_prerequisites(db, wrong)
        db.execute("DELETE FROM revisions WHERE kind='review_decision'")
        with self.assertRaisesRegex(ValueError, "earlier accepted"):
            verify_prerequisites(db, content)
        verify_prerequisites(db, {"milestone":{"id":"m2"},"relations":[]})

    def test_a_step_that_atlas_unlocked_needs_only_the_locks_it_kept(self):
        (mission, revision, step), freed = next(x for x in FREED.items() if x[0][2] == "m3")
        self.assertEqual(freed, ["m2"])
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("CREATE TABLE revisions(id,revision,kind,body,seq); CREATE TABLE relations(id,revision,target,consumed,type,role)")
        def record(id, ver, kind, content, seq):
            db.execute("INSERT INTO revisions VALUES(?,?,?,?,?)", (id, ver, kind, json.dumps({"content":content}), seq))
        steps = [{"id":"m1"}, {"id":"m2","depends_on":["m1"]}, {"id":step,"depends_on":["m1","m2"]}]
        record("reading","b","investigation",{"milestone":{"id":"m1"}},2)
        record("review","c","review_decision",{"target":{"id":"reading","revision":"b"},"referee_round":{"verdict":"accept"}},2)
        for version in (revision, "f"*64):
            record(mission,version,"question",{"mission":{"milestones":steps}},1)
            db.execute("INSERT INTO relations VALUES('reading','b',?,?,'explores','revision investigated')", (mission,version))
        def result(version):
            return {"milestone":{"id":step,"prerequisites":[{"id":"reading","revision":"b","milestone":"m1"}],
                                 "pack":{"body":{"prerequisite_policy":"accepted_revision","target":{"id":mission,"revision":version},"depends_on":["m1"]}}},
                    "relations":[{"id":"reading","revision":"b","type":"requires","role":"accepted completion of prerequisite m1"}]}
        verify_prerequisites(db, result(revision))
        with self.assertRaisesRegex(ValueError, "differ from the fixed mission"):
            verify_prerequisites(db, result("f"*64))
        # An answer signed before the lock was taken off names both results, and each is checked.
        both = result(revision)
        both["milestone"]["pack"]["body"]["depends_on"] = ["m1", "m2"]
        with self.assertRaisesRegex(ValueError, "differ from the fixed mission"):
            verify_prerequisites(db, both)
        both["milestone"]["prerequisites"].append({"id":"second","revision":"d","milestone":"m2"})
        both["relations"].append({"id":"second","revision":"d","type":"requires","role":"accepted completion of prerequisite m2"})
        with self.assertRaisesRegex(ValueError, "earlier accepted"):
            verify_prerequisites(db, both)
        record("second","d","investigation",{"milestone":{"id":"m2"}},3)
        record("decision","e","review_decision",{"target":{"id":"second","revision":"d"},"referee_round":{"verdict":"accept"}},3)
        db.execute("INSERT INTO relations VALUES('second','d',?,?,'explores','revision investigated')", (mission,revision))
        verify_prerequisites(db, both)
        both["milestone"]["prerequisites"].reverse()
        both["relations"].reverse()
        with self.assertRaisesRegex(ValueError, "differ from the fixed mission"):
            verify_prerequisites(db, both)
