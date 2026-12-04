"""Check archived gap evidence and its award against the previously published milestone."""

from .records import canonical, digest, parse

FIELDS = {
    "ambiguous_source": {"passage", "first_reading", "second_reading"},
    "missing_premise": {"passage", "missing", "searches"},
    "missing_library": {"statement", "lean_query", "atlas_query"},
    "missing_material": {"missing", "locations", "observations"},
    "resource_limit": {"limit", "log", "run_url"},
}


def verify_gap(db, investigation, decision, award_count):
    content = investigation["content"]
    gap = content["gap"]
    fixed = {k: v for k, v in gap.items() if k not in ("sha256", "pack_sha256")}
    milestone = content["milestone"]
    pack = milestone["pack"]
    if (
        digest(canonical(fixed)) != gap["sha256"]
        or not gap.get("pack_sha256")
        or set(gap["evidence"]) != FIELDS[gap["reason"]]
    ):
        raise ValueError("Gap evidence differs from its fixed reason or fingerprint")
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
        or award_count != int(not no_award)
        or round_.get("gap_return") != expected
        or round_["verdict"] != "accept"
        or len(set(round_["commitments"])) != 2
    ):
        raise ValueError("Gap review or entitlement differs from the accepted evidence")
