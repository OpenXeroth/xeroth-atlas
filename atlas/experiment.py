"""Verify the order and outcome of a registered deterministic experiment during restore."""
from datetime import datetime
from decimal import Decimal
from fractions import Fraction

from .printed_number import DECIMAL
from .records import canonical, digest


def verify_experiment(content, round_, execution):
    plan = dict(content["experiment"])
    fingerprint = plan.pop("sha256")
    if not execution or "experiment" not in execution:
        raise ValueError("Missing registered experiment execution")
    observation = execution["experiment"]
    milestone = content["milestone"]
    pack = milestone["pack"]
    if (digest(canonical(plan)) != fingerprint or observation["plan_sha256"] != fingerprint
            or plan["milestone"] != milestone["id"] or plan["target"] != execution["target"]
            or plan["protocol"] != content["method"] or plan["uncertainty"] != content["limits"]
            or pack["sha256"] != digest(canonical(pack["body"])) or pack["sha256"] != plan["pack_sha256"]
            or pack["body"]["task_type"] != 17 or milestone["evidence_kind"] != "experiment"
            or len(execution["checks"]) != 1 or plan["file"] != execution["checks"][0]["file"]):
        raise ValueError("Experiment registration differs from its program, protocol or milestone")
    if datetime.fromisoformat(observation["lodged_at"].replace("Z","+00:00")) >= datetime.fromisoformat(observation["started_at"].replace("Z","+00:00")):
        raise ValueError("Experiment execution did not follow registration")
    first, rerun = observation["initial"], observation["rerun"]
    if first != rerun or not DECIMAL.fullmatch(first["value"]) or not DECIMAL.fullmatch(plan["printed"]):
        raise ValueError("Experiment executions disagree")
    actual, expected = Decimal(first["value"]), Decimal(plan["printed"])
    agrees = abs(Fraction(actual)-Fraction(expected)) <= Fraction(10)**expected.as_tuple().exponent/2
    outcome = "prediction_supported" if agrees else "prediction_contradicted"
    raw = f'{plan["quantity"]}\t{first["value"]}\t{plan["unit"]}\n'.encode()
    check = execution["checks"][0]
    if (digest(raw) != observation["initial_stdout_sha256"] or digest(raw) != check["stdout_sha256"]
            or len(raw) != check["stdout_bytes"] or observation["outcome"] != outcome or content["outcome"] != outcome
            or first["outcome"] != ("matches" if agrees else "differs")):
        raise ValueError("Experiment outcome differs from the registered prediction or captured output")
    commitments = round_["commitments"] + ([round_["senior_commitment"]] if round_.get("senior_commitment") else [])
    if commitments != [r["commitment"] for r in round_.get("calculation_reviews", [])]:
        raise ValueError("Experiment lacks the sealed protocol and result comparisons")
