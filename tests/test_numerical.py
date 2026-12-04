import unittest
from copy import deepcopy

from atlas.numerical import check_receipt


class NumericalReceiptTest(unittest.TestCase):
    def test_fisher_recovery_and_changes(self):
        receipt = {
            "checker": "atlas-numerical-evidence/1",
            "scope": "Arithmetic on the supplied counts",
            "source": "https://example.org/paper",
            "locator": "Table 1",
            "input": {
                "method": "fisher-exact/v1",
                "counts": "3 1\n1 3",
                "rule": "greater",
                "reported": "<0.05",
                "expected": "incompatible",
            },
            "output": {
                "p_exact": {"numerator": "17", "denominator": "70"},
                "possible_tables": 5,
            },
        }
        check_receipt(receipt)
        for field, value in (
            ("counts", "9999 1\n1 3"),
            ("counts", "3 1 0\n1 3"),
            ("expected", "compatible"),
        ):
            changed = deepcopy(receipt)
            changed["input"][field] = value
            with self.assertRaises(ValueError):
                check_receipt(changed)
        receipt["output"]["p_exact"]["numerator"] = "1"
        with self.assertRaises(ValueError):
            check_receipt(receipt)
