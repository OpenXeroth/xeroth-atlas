import unittest

from atlas.numerical import check_receipt


class PrintedReport(unittest.TestCase):
    def test_independent_reconstruction_refuses_wrong_tail_and_scope(self):
        case = {
            "checker": "atlas-numerical-evidence/1", "source": "https://example.org/report",
            "locator": "Worked example", "scope": "Internal consistency of a printed test statistic and probability",
            "input": {"method":"reported-significance/v1", "counts":"t 28 2.0", "reported":"<.05",
                      "rule":"conventional-tails", "expected":"compatible"},
            "output": {"tail":"two-sided", "conclusion":"compatible"},
        }
        check_receipt(case)
        for change in [{"scope":"Arithmetic on the supplied counts"},
                       {"output":{"tail":"upper","conclusion":"compatible"}},
                       {"input":{**case["input"],"counts":"t 28 2.00"}}]:
            with self.assertRaises(ValueError):
                check_receipt({**case, **change})
