"""Check the numbered public statement against the cited revision during restore."""
import json
import re


def verify_claim_check(db, item, records):
    c = item["content"]
    spec = c["claim_check"]
    target = spec["target"]
    key = target["id"], target["revision"]
    if item["kind"] != "investigation" or "milestone" in c or not any(
        (e["id"], e["revision"]) == key and e["type"] == "explores" for e in c["relations"]
    ):
        raise ValueError("Claim check must be a separate investigation of its target")
    r = next((r for r in records if (r["id"], r["revision"]) == key), None)
    if not r:
        row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", key).fetchone()
        if not row:
            raise ValueError("Missing public claim revision")
        r = json.loads(row[0])
    source = r["content"]
    claims = source.get("opportunity", {}).get("known_results") or []
    if not claims and "source_claim" in source:
        claims = [source["source_claim"]["statement"]]
    if not claims and r["kind"] == "source":
        match = re.search(r"^statement: ([^\n\r]+)", source.get("body", ""), re.MULTILINE)
        if match:
            claims = [match.group(1)]
    if not claims and r["kind"] == "investigation" and "claim_check" not in source:
        claims = [source["body"]]
    n = spec["number"]
    if not 1 <= n <= len(claims) or spec["statement"] != claims[n - 1]:
        raise ValueError("Claim differs from the cited revision")
