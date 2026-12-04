"""Exercise the mission workflow on a disposable Atlas instance.

A contributor proposes a mission; a separate editor account assesses and
publishes it; the contributor takes it on and submits Lean evidence against a
milestone; the editor accepts it; the mission page then shows the milestone
with its accepted evidence. Run against a local `wrangler dev` (default) or the
restricted preview with --secrets and --config.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import subprocess
import sys
import uuid
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))
from atlas.records import digest  # noqa: E402
from native_operator import call as native_call  # noqa: E402


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--origin", default="http://127.0.0.1:8793")
    p.add_argument("--config", default=str(ROOT / "site/wrangler.json"))
    p.add_argument("--secrets")
    p.add_argument("--anchor", help="ID of a research collection record to start the mission from")
    p.add_argument("--related", help="ID of a research collection record named as related")
    args = p.parse_args()
    base = args.origin.rstrip("/")
    host = urlsplit(base).hostname
    if host not in {"localhost", "127.0.0.1"} and not host.startswith("xeroth-atlas-preview."):
        raise SystemExit("Use the preview or a disposable local instance")
    secrets_cfg = json.loads(Path(args.secrets).read_text()) if args.secrets else {}
    headers = {"accept": "application/json", "Origin": base, "User-Agent": "XerothAtlas-MissionExercise/0.1"}
    if "PREVIEW_KEY" in secrets_cfg:
        headers["x-atlas-preview"] = secrets_cfg["PREVIEW_KEY"]

    def request(path, form=None, key=None, expected=200, raw=False):
        h = dict(headers)
        if key:
            h["Authorization"] = "Bearer " + key
        req = Request(base + path, headers=h, data=urlencode(form).encode() if form is not None else None)
        try:
            with urlopen(req, timeout=60) as r:
                code, data = r.status, r.read()
        except HTTPError as e:
            code, data = e.code, e.read()
        if code != expected:
            raise AssertionError((path, code, expected, data[:600]))
        return data if raw else json.loads(data)

    act = lambda name, form, **kw: request("/actions/" + name, form, **kw)  # noqa: E731
    proposer = act("register", {"credit": "Mission exercise proposer"})["personal_key"]
    editor = act("register", {"credit": "Mission exercise checker"})["personal_key"]
    def set_role(key, role):
        account = request("/api/v1/account", key=key)
        if "STORE_ADMIN_KEY" in secrets_cfg:
            native_call(str(Path(args.config).resolve()), "role",
                        {"account": account["id"], "role": role, "reason": "Disposable mission exercise"})
        else:
            subprocess.run(
                [str(ROOT / "site/node_modules/.bin/wrangler"), "--config", str(Path(args.config).resolve()),
                 "d1", "execute", "DB", "--local", "--command",
                 f"UPDATE desk_accounts SET role='{role}' WHERE id='{account['id']}'"],
                cwd=ROOT / "site", check=True, capture_output=True)

    set_role(editor, "editor")

    anchor = (
        request("/api/v1/records/" + quote(args.anchor, safe=""))["record"]
        if args.anchor
        else request("/api/v1/records?kind=statement")["results"][0]
    )
    proposal = dict(
        target=anchor["id"], revision=anchor["revision"],
        field="Mathematical optics",
        title="Does the normalized profile error vanish linearly in the gain variation?",
        question="For finite nonnegative profiles with column gains in [1-e, 1+e], bound the error of maximum normalization and find whether the bound is linear in e.",
        importance="It says how much gain variation the reference recovery tolerates.",
        known="Exact recovery holds for constant gain.\nEqual mean intensity is not sufficient.",
        opportunity_class="computational_exploration",
        classification_basis="A finite calculation decides the first case.",
        prior_queries="normalized reference amplitude gain variation bound",
        prior_sources="https://arxiv.org/abs/1904.10695v1",
        prior_scope="The source paper and its Atlas records only.",
        prior_conclusion="No bound found in the source.",
        first_action="Work the two-pixel case by hand.",
        distinguishing="A profile where the error is not linear in e.",
        milestone1_title="Two-pixel bound", milestone1_task="Prove the error bound for two pixels in Lean.",
        milestone1_evidence="lean_proof, argument", milestone1_done="A kernel-checked theorem with no sorry.",
        milestone2_title="General bound", milestone2_task="Extend to n pixels.", milestone2_evidence="argument",
        milestone2_done="A proof or a counterexample.", milestone2_after="1",
        deliverable="A bound with its equality case.",
        review_criteria="Check the normalization at the maximizing pixel.",
        prerequisites="Elementary inequalities",
        resources="Laptop CPU",
        limits="Positive gains, e below one.",
        proposer_kind="person",
        related=args.related or "",
        assistance="Integration exercise; no assistant.",
    )
    act("mission-preview", {**proposal, "milestone1_evidence": "telepathy"}, key=proposer, expected=422)
    act("mission-preview", {**proposal, "field": "Papers"}, key=proposer, expected=422)
    act("mission-preview", {**proposal, "milestone2_after": "7"}, key=proposer, expected=422)
    preview = act("mission-preview", proposal, key=proposer)
    assert preview["public_fields"]["milestones"][1]["depends_on"] == ["m1"]
    draft = act("mission-submit", {**proposal, "preview": preview["preview"], "attest": "yes"}, key=proposer)
    request("/api/v1/desk/queue", key=proposer, expected=403)
    queue = request("/api/v1/desk/queue", key=editor)["results"]
    item = next(x for x in queue if x["id"] == draft["id"])
    assert item["proposal"]["mode"] == "mission"
    act("decide", {"draft": draft["id"], "decision": "accepted", "reason": "no assessment"}, key=editor, expected=422)
    referees = [act("register", {"credit": f"Disposable test referee {i}"})["personal_key"] for i in (1, 2, 3)]
    try:
        for key in referees:
            set_role(key, "reviewer")
        assigned = [key for key in referees if any(x["id"] == draft["id"] for x in request("/api/v1/desk/queue", key=key)["results"])]
        assert len(assigned) == 2
        outsider = next(key for key in referees if key not in assigned)
        report = {"draft": draft["id"], "verdict": "accept", "basis": "operator", "inspected": "Proposal and anchor record.",
                  "reason": "First disposable referee report."}
        act("assess", report, key=assigned[0], expected=409)
        act("assess", {**report, "proposal_sha": "0" * 64}, key=assigned[0], expected=409)
        report["proposal_sha"] = item["nonce"]
        act("assess", report, key=outsider, expected=403)
        with ThreadPoolExecutor(max_workers=4) as pool:
            receipts = list(pool.map(lambda _: act("assess", report, key=assigned[0]), range(4)))
        assert len({r["assessment"] for r in receipts}) == 1
        assert len(receipts[0]["assessment"]) == 64
        act("assess", {**report, "reason": "Replacement opinion."}, key=assigned[0], expected=409)
        other = next(x for x in request("/api/v1/desk/queue", key=assigned[1])["results"] if x["id"] == draft["id"])
        assert other["assessment"] is None and other["round"]["reports"] == []
        early = next(x for x in request("/api/v1/desk/queue", key=editor)["results"] if x["id"] == draft["id"])
        assert early["assessment"] is None and early["round"]["reports"] == []
        second_report = {**report, "reason": "Second disposable referee report."}
        second = act("assess", second_report, key=assigned[1])
        assert second["assessment"] != receipts[0]["assessment"]
        for key, own, hidden in [(assigned[0], report, second_report), (assigned[1], second_report, report)]:
            page = request("/review-desk", key=key, raw=True).decode()
            assert own["reason"] in page and hidden["reason"] not in page
            assert "Your assessment is final for this revision." in page
    finally:
        for key in referees:
            set_role(key, "contributor")

    assessed = act("assess", {"draft": draft["id"], "proposal_sha": item["nonce"], "basis": "second_model",
                              "reason": "Well posed; milestones have completion tests.", "inspected": "Proposal and anchor record."}, key=editor)
    accepted = act("decide", {"draft": draft["id"], "proposal_sha": item["nonce"], "assessment": assessed["assessment"],
                              "decision": "accepted", "reason": "Published as a mission."}, key=editor)
    mission_id = accepted["record"]["id"]
    m = request("/api/v1/missions/" + quote(mission_id, safe=""))
    decision = request("/api/v1/records/" + quote(m["decision"]["id"], safe="") + "?revision=" + m["decision"]["revision"])
    witness = decision["record"]["content"]["referee_round"]
    assert witness["revision"] == report["proposal_sha"] and witness["verdict"] == "accept"
    assert set(witness["commitments"]) == {second["assessment"], receipts[0]["assessment"]}
    if args.related:
        assert any(r["id"] == args.related for r in m["relations"]), m["relations"]
    assert m["disposition"] == "available" and len(m["milestones"]) == 2, m
    assert any(x["id"] == mission_id for x in request("/api/v1/missions?disposition=available")["results"])
    assert b"Two-pixel bound" in request("/missions/" + quote(mission_id, safe=""), raw=True)
    assert "Done when" in request("/api/v1/missions/" + quote(mission_id, safe="") + "/brief", raw=True).decode()

    act("join-mission", {"record": mission_id}, key=proposer)
    assert [c["credit"] for c in request("/api/v1/missions/" + quote(mission_id, safe=""))["crew"]] == ["Mission exercise proposer"]

    lean = "theorem two_pixel (a b : Nat) (h : a ≤ b) : a ≤ b := h\n"
    evidence = dict(
        target=mission_id, revision=m["revision"], mode="investigation", milestone="m1", evidence_kind="lean_proof",
        title="Two-pixel bound in Lean", finding="The bound holds for two pixels.", method="Lean 4 with Mathlib.",
        evidence="https://arxiv.org/abs/1904.10695v1", locator="Equation (2)", limits="Two pixels.",
        next="Extend to n pixels.", assistance="Exercise.", attachment1_text=lean, attachment1_purpose="proof",
        builds_on=anchor["id"],
    )
    act("preview", {**evidence, "evidence_kind": "experiment"}, key=proposer, expected=422)
    act("preview", {**evidence, "milestone": "m9"}, key=proposer, expected=422)
    ep = act("preview", evidence, key=proposer)
    assert ep["public_fields"]["milestone"] == {"id": "m1", "evidence_kind": "lean_proof"}
    sub = act("submit", {**evidence, "preview": ep["preview"], "attest": "yes"}, key=proposer)
    item = next(x for x in request("/api/v1/desk/queue", key=editor)["results"] if x["id"] == sub["id"])
    assert request(item["files"][0], key=editor, raw=True).decode() == lean
    a2 = act("assess", {"draft": sub["id"], "proposal_sha": item["nonce"], "basis": "second_model",
                        "reason": "Kernel check passed.", "inspected": "Lean file."}, key=editor)
    act("decide", {"draft": sub["id"], "proposal_sha": item["nonce"], "assessment": a2["assessment"], "decision": "accepted",
                   "reason": "Milestone evidence accepted."}, key=editor)
    m = request("/api/v1/missions/" + quote(mission_id, safe=""))
    assert m["milestones"][0]["state"] == "evidence accepted" and m["milestones"][1]["state"] == "open", m["milestones"]
    record = request("/api/v1/records/" + quote(m["milestones"][0]["accepted_evidence"][0]["id"], safe=""))
    assert record["status"]["review"] == "editorially_reviewed", record["status"]
    assert any(r["id"] == anchor["id"] and r["type"] == "requires" for r in record["record"]["content"]["relations"])

    # The editor's own milestone evidence cannot be accepted on its own assessment.
    own = act("preview", {**evidence, "milestone": "m2", "evidence_kind": "argument", "title": "Own evidence",
                          "attachment1_text": "", "attachment1_purpose": ""}, key=editor)
    own_draft = act("submit", {**evidence, "milestone": "m2", "evidence_kind": "argument", "title": "Own evidence",
                               "attachment1_text": "", "attachment1_purpose": "", "preview": own["preview"], "attest": "yes"}, key=editor)
    item = next(x for x in request("/api/v1/desk/queue", key=editor)["results"] if x["id"] == own_draft["id"])
    self_assessed = act("assess", {"draft": own_draft["id"], "proposal_sha": item["nonce"], "reason": "Mine.", "inspected": "Mine."}, key=editor)
    act("decide", {"draft": own_draft["id"], "proposal_sha": item["nonce"], "assessment": self_assessed["assessment"],
                   "decision": "accepted", "reason": "Self."}, key=editor, expected=422)
    act("decide", {"draft": own_draft["id"], "proposal_sha": item["nonce"], "decision": "closed", "reason": "Exercise."}, key=editor)
    act("leave-mission", {"record": mission_id}, key=proposer)
    assert request("/api/v1/missions/" + quote(mission_id, safe=""))["crew"] == []
    set_role(editor, "contributor")
    assert request("/questions", raw=True)  # redirects to /missions
    print(json.dumps({"mission": mission_id, "milestone_evidence": m["milestones"][0]["accepted_evidence"][0]["id"]}))


if __name__ == "__main__":
    main()
