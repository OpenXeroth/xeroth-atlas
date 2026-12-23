"""Check archived gap evidence and its award against the previously published milestone."""

from pathlib import Path
from .records import canonical, digest, parse

RULES = parse(
    (Path(__file__).resolve().parents[1] / "schemas/gap-reasons-v1.json").read_bytes()
)


def verify_gap(db, investigation, decision, award_count, *, certified=True):
    content = investigation["content"]
    gap = content["gap"]
    fixed = {k: v for k, v in gap.items() if k not in ("sha256", "pack_sha256")}
    milestone = content["milestone"]
    pack = milestone["pack"]
    if (
        digest(canonical(fixed)) != gap["sha256"]
        or not gap.get("pack_sha256")
        or set(gap["evidence"]) != set(RULES[gap["reason"]]["fields"])
    ):
        raise ValueError("Gap evidence differs from its fixed reason or fingerprint")
    contract = {
        "version": "atlas.gap-pack/1",
        "parent": pack["sha256"],
        "target": pack["body"]["target"],
        "milestone": milestone["id"],
        "evidence_kind": milestone["evidence_kind"],
        "reasons": RULES,
        "submit": {
            "reason": "gap_reason",
            "evidence": "Prefix the listed evidence fields with gap_.",
            "preview": "/actions/preview",
            "confirm": "/actions/submit",
        },
        "checks": [
            "Two assigned reviewers must each record the result of testing the exact obstacle.",
            "Only the first confirmed gap on this item is eligible. Proving gaps earn no certificate.",
            "A confirmed obstacle keeps the milestone open for subsequent completion.",
        ],
    }
    rule = RULES[gap["reason"]]
    if (
        digest(canonical(pack["body"])) != pack["sha256"]
        or digest(canonical(contract)) != gap["pack_sha256"]
        or gap["review_test"] != rule["test"]
        or gap["follow_up"] != rule["follow"]
    ):
        raise ValueError("Published gap pack or review test differs")
    target = pack["body"]["target"]
    question = db.execute(
        "SELECT body FROM revisions WHERE id=? AND revision=? AND kind='question'",
        (target["id"], target["revision"]),
    ).fetchone()
    if not question or not any(
        r["id"] == target["id"]
        and r["revision"] == target["revision"]
        and r["type"] == "explores"
        for r in content["relations"]
    ):
        raise ValueError("Gap does not explore its earlier mission revision")
    mission = parse(question[0])["content"].get("mission", {})
    item = next(
        (m for m in mission.get("milestones", []) if m["id"] == milestone["id"]), {}
    )
    no_award = milestone["evidence_kind"] == "lean_proof" or bool(
        item.get("formal_challenge")
    )
    certificate = "none_for_proving" if no_award else "first_verified_gap"
    round_ = decision["content"]["referee_round"]
    expected = {
        "reason": gap["reason"],
        "sha256": gap["sha256"],
        "certificate": certificate,
    }
    if (
        gap["certificate"] != certificate
        or award_count != int(certified and not no_award)
        or round_.get("gap_return") != expected
        or round_["verdict"] != "accept"
        or len(set(round_["commitments"])) != 2
    ):
        raise ValueError("Gap review or entitlement differs from the accepted evidence")


def verify_resolution(db, investigation, decision):
    content = investigation["content"]
    resolution = content["gap_resolution"]
    original = resolution["gap"]
    row = db.execute(
        "SELECT body FROM revisions WHERE id=? AND revision=? AND kind='investigation'",
        (original["id"], original["revision"]),
    ).fetchone()
    if not row:
        raise ValueError("The resolved gap predates no accepted investigation")
    gap = parse(row[0])["content"]
    binding = {k: resolution[k] for k in ("sha256", "gap", "outcome")}
    inputs = {k: v for k, v in resolution.items() if k != "sha256"}
    if (
        digest(canonical(inputs)) != resolution["sha256"]
        or gap["gap"]["sha256"] != resolution["original_sha256"]
        or gap["milestone"]["id"] != content["milestone"]["id"]
        or gap["milestone"]["pack"]["body"]["target"]
        != content["milestone"]["pack"]["body"]["target"]
        or not any(
            x["type"] == "requires"
            and x["id"] == original["id"]
            and x["revision"] == original["revision"]
            for x in content["relations"]
        )
        or decision["content"]["referee_round"].get("gap_resolution") != binding
    ):
        raise ValueError(
            "Gap resolution differs from the original evidence, verdict or mission"
        )
