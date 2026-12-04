from copy import deepcopy
import json
from pathlib import Path
from unittest import TestCase

from atlas.worked import verify_worked


class WorkedArchiveTests(TestCase):
    def test_archived_witness_is_bound_to_the_original_source(self):
        fixture = json.loads(
            (Path(__file__).parent / "fixtures/arithmetic-instance.json").read_bytes()
        )
        worked = fixture["worked"]
        check = {
            "worked_instance": worked,
            "blind_readback": fixture["reading"],
            "toolchain_image": worked["receipt"]["toolchain_image"],
        }
        source = "import Std.Tactic\nnamespace AtlasOwner\ntheorem negative_pairs (n : Nat) (h : 2 ≤ n) : ((2 * n) * (2 * n - 2)) / 2 = (2 * n) * (n - 1) := by sorry\nend AtlasOwner\n"
        mission = {"formal_challenge": {"source": source, "worked_values": [3]}}
        verify_worked(check, mission)
        for changed in (
            source.replace("2 ≤ n", "2 < n"),
            source.replace(" : Nat", " : Int"),
        ):
            with self.assertRaisesRegex(ValueError, "different declaration"):
                verify_worked(
                    check,
                    {"formal_challenge": {"source": changed, "worked_values": [3]}},
                )
        other = deepcopy(check)
        other["worked_instance"]["solution"] = worked["solution"].replace(
            "2 ≤ v1", "True"
        )
        with self.assertRaisesRegex(ValueError, "witness"):
            verify_worked(other, mission)
