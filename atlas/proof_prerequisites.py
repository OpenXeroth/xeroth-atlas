"""Recover direct proof dependencies against the earlier independently accepted targets."""
from .records import parse


def verify_prerequisite_replays(db, result, replay):
    items = replay.get("prerequisite_replays", [])
    if not items:
        return
    pins = result["content"]["milestone"].get("prerequisites", [])
    seen = set()
    for item in items:
        pin = item["prerequisite"]
        key = (pin["id"], pin["revision"], item["solution_sha256"])
        primary = next((c for c in replay["checks"] if c["solution_sha256"] == item["solution_sha256"]), None)
        if (key in seen or pin not in pins or not primary
                or item["theorem"] not in primary.get("direct_references", {}).get("proof_theorems", {}).get("names", [])):
            raise ValueError("Prerequisite replay differs from the submitted proof or its mission")
        seen.add(key)
        prior = db.execute("""SELECT r.body, v.body FROM revisions r JOIN revisions v ON v.seq=r.seq
            WHERE r.id=? AND r.revision=? AND r.kind='investigation' AND v.kind='review_decision'
              AND json_extract(v.body,'$.content.target.id')=r.id AND json_extract(v.body,'$.content.target.revision')=r.revision
              AND json_extract(v.body,'$.content.referee_round.verdict')='accept'""", (pin["id"], pin["revision"])).fetchone()
        if not prior:
            raise ValueError("Missing accepted prerequisite")
        milestone = parse(prior[0])["content"]["milestone"]
        fixed = milestone["pack"]["body"]["fixed_theorem"]
        if (milestone["id"] != pin["milestone"] or fixed["theorem"] != item["theorem"]
                or fixed["sha256"] != item["challenge_sha256"] or fixed["toolchain_image"] != primary["toolchain_image"]):
            raise ValueError("Earlier prerequisite declaration differs")
        if item["status"] == "verified":
            earlier = parse(prior[1])["content"]["referee_round"]["kernel_replay"]["checks"]
            if not any(c["challenge_export_sha256"] == item["challenge_export_sha256"]
                       and c["challenge_sha256"] == fixed["sha256"] and c["theorem"] == fixed["theorem"]
                       and c["toolchain_image"] == primary["toolchain_image"] for c in earlier):
                raise ValueError("Earlier prerequisite export differs")
