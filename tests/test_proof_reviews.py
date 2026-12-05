import unittest
from copy import deepcopy

from atlas.proof_prerequisites import verify_proof_reviews
from atlas.records import canonical, digest


class ProofReviewTests(unittest.TestCase):
    def test_accepting_receipt_after_a_split(self):
        replay = {"checks": [{"theorem": "Example.result"}]}
        first, second, senior = [char * 64 for char in "abc"]
        reviewed = {"proof_review_version": 1}
        decision = {"commitments": [first, second], "senior_commitment": senior, "kernel_replay": replay,
                    "proof_reviews": {"commitments": [second, senior], "receipt_sha256": digest(canonical(replay))}}
        verify_proof_reviews(reviewed, decision)
        for seats in ([first, second], [senior, senior], [second, "d" * 64]):
            changed = deepcopy(decision)
            changed["proof_reviews"]["commitments"] = seats
            with self.assertRaises(ValueError):
                verify_proof_reviews(reviewed, changed)
        changed = deepcopy(decision)
        changed["kernel_replay"]["checks"] = []
        with self.assertRaises(ValueError):
            verify_proof_reviews(reviewed, changed)
        with self.assertRaises(ValueError):
            verify_proof_reviews(reviewed, {"kernel_replay": replay})
        verify_proof_reviews({}, {"kernel_replay": replay})
