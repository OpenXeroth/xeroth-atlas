"""Exercise mission review, publication and a written argument on a local Worker."""

from concurrent.futures import ThreadPoolExecutor
import json
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from rehearse import assigned_pair, local_roles


def run(base, state, key, _publisher, anchor_id=None, related=None):
    headers = {"accept": "application/json", "Origin": base, "x-atlas-preview": key}

    def request(path, form=None, key=None, expected=200, raw=False):
        h = dict(headers)
        if key:
            h["Authorization"] = "Bearer " + key
        req = Request(
            base + path, headers=h, data=urlencode(form).encode() if form is not None else None
        )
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
    editor, referees = local_roles(state, act, request)

    anchor = (
        request("/api/v1/records/" + quote(anchor_id, safe=""))["record"]
        if anchor_id
        else request("/api/v1/records?kind=statement")["results"][0]
    )
    proposal = dict(
        target=anchor["id"],
        revision=anchor["revision"],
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
        milestone1_title="Two-pixel bound",
        milestone1_task="Bound the error for two pixels with 0 <= e <= 1/2.",
        milestone1_evidence="argument",
        milestone1_done="A written inequality uniform in the input profile.",
        milestone2_title="General bound",
        milestone2_task="Extend the bound of milestone 1 to n pixels.",
        milestone2_evidence="argument",
        milestone2_done="A proof or a counterexample.",
        milestone2_after="1",
        deliverable="A uniform linear bound for nonzero profiles.",
        review_criteria="Check the normalization at the maximizing pixel.",
        prerequisites="Elementary inequalities",
        resources="Laptop CPU",
        limits="Positive gains, e below one.",
        proposer_kind="person",
        related=related or "",
        assistance="Integration exercise; no assistant.",
    )
    act("mission-preview", {**proposal, "milestone1_evidence": "telepathy"}, key=proposer, expected=422)
    act("mission-preview", {**proposal, "field": "Papers"}, key=proposer, expected=422)
    act("mission-preview", {**proposal, "milestone2_after": "7"}, key=proposer, expected=422)
    act("mission-preview", {**proposal, "milestone2_task": "Extend to n pixels."}, key=proposer, expected=422)
    preview = act("mission-preview", proposal, key=proposer)
    assert preview["public_fields"]["milestones"][1]["depends_on"] == ["m1"]
    draft = act(
        "mission-submit", {**proposal, "preview": preview["preview"], "attest": "yes"}, key=proposer
    )
    request("/api/v1/desk/queue", key=proposer, expected=403)
    queue = request("/api/v1/desk/queue", key=editor)["results"]
    item = next(x for x in queue if x["id"] == draft["id"])
    assert item["proposal"]["mode"] == "mission"
    act(
        "decide",
        {"draft": draft["id"], "decision": "accepted", "reason": "no assessment"},
        key=editor,
        expected=422,
    )
    assigned = assigned_pair(request, referees, draft["id"])
    outsider = next(key for key in referees if key not in assigned)
    report = {
        "draft": draft["id"],
        "verdict": "accept",
        "review_milestone": "m1",
        "review_input_pack": item["proposal"]["proposal_pack_sha256"],
        "review_prior_query": proposal["prior_queries"],
        "review_prior_source": proposal["prior_sources"],
        "inspected": "Proposal and anchor record.",
        "reason": "First disposable referee report.",
    }
    act("assess", report, key=assigned[0], expected=409)
    act("assess", {**report, "proposal_sha": "0" * 64}, key=assigned[0], expected=409)
    report["proposal_sha"] = item["nonce"]
    act("assess", report, key=outsider, expected=403)
    act("assess", {**report, "review_input_pack": "0" * 64}, key=assigned[0], expected=409)
    # Return a real proposal via the same two seals as production. No editor decision.
    first = {**report, "verdict": "reject", "reason": "Bound the zero denominator."}
    act("assess", first, key=assigned[0])
    def mine():
        return next(x for x in request("/api/v1/desk/mine", key=proposer)["results"] if x["id"] == draft["id"])
    check = {"draft": draft["id"], "proposal_sha": item["nonce"]}
    act("process-sealed", check, key=outsider, expected=404)
    assert act("process-sealed", check, key=proposer)["status"] == "review"
    assert not mine()["feedback"]
    act("assess", {**first, "reason": "Check the positive gains."}, key=assigned[1])
    for _ in range(60):
        returned = mine()
        if returned["status"] == "revision requested":
            break
        time.sleep(0.1)
    assert returned["status"] == "revision requested", returned["feedback"]
    assert "zero denominator" in returned["feedback"] and "positive gains" in returned["feedback"]
    url = "/contribute?revise=" + draft["id"]
    request(url, key=outsider, expected=404, raw=True)
    form = request(url, key=proposer, raw=True)
    assert b"mission-preview" in form and b"zero denominator" in form
    assert proposal["milestone2_task"].encode() in form
    changed = {**proposal, "revise": draft["id"], "previous": item["nonce"],
               "revision_response": "Explicitly exclude vanishing denominators.",
               "limits": "Only positive gains and a strictly positive denominator."}
    act("mission-preview", changed, key=outsider, expected=404)
    preview = act("mission-preview", changed, key=proposer)
    lodgement = {**changed, "preview": preview["preview"], "attest": "yes"}
    revised = act("mission-submit", lodgement, key=proposer)
    assert revised == act("mission-submit", lodgement, key=proposer)
    assert revised["id"] == draft["id"] and revised["status"] == "received"
    assert mine()["nonce"] != item["nonce"] and not mine()["feedback"]
    act("process-sealed", check, key=proposer, expected=409)
    act("mission-preview", {**changed, "limits": "Stale edit."}, key=proposer, expected=409)
    assigned = assigned_pair(request, referees, draft["id"])
    report["proposal_sha"] = preview["preview"]
    item = mine()
    with ThreadPoolExecutor(max_workers=4) as pool:
        receipts = list(pool.map(lambda _: act("assess", report, key=assigned[0]), range(4)))
    assert len({r["assessment"] for r in receipts}) == 1
    assert len(receipts[0]["assessment"]) == 64
    act("assess", {**report, "reason": "Replacement opinion."}, key=assigned[0], expected=409)
    other = next(
        x for x in request("/api/v1/desk/queue", key=assigned[1])["results"] if x["id"] == draft["id"]
    )
    assert other["assessment"] is None and other["round"]["reports"] == []
    early = next(
        x for x in request("/api/v1/desk/queue", key=editor)["results"] if x["id"] == draft["id"]
    )
    assert early["assessment"] is None and early["round"]["reports"] == []
    second_report = {**report, "reason": "Second disposable referee report."}
    second = act("assess", second_report, key=assigned[1])
    assert second["assessment"] != receipts[0]["assessment"]
    for key, own, hidden in [(assigned[0], report, second_report), (assigned[1], second_report, report)]:
        page = request("/review-desk/submissions/" + draft["id"], key=key, raw=True).decode()
        assert own["reason"] in page and hidden["reason"] not in page
        assert "Your assessment is final for this revision." in page

    assessed = act(
        "assess",
        {
            "draft": draft["id"],
            "proposal_sha": item["nonce"],
            "basis": "operator",
            "reason": "Well posed; milestones have completion tests.",
            "inspected": "Proposal and anchor record.",
        },
        key=editor,
    )
    accepted = act(
        "decide",
        {
            "draft": draft["id"],
            "proposal_sha": item["nonce"],
            "assessment": assessed["assessment"],
            "decision": "accepted",
            "reason": "Published as a mission.",
        },
        key=editor,
    )
    mission_id = accepted["record"]["id"]
    m = request("/api/v1/missions/" + quote(mission_id, safe=""))
    decision = request(
        "/api/v1/records/"
        + quote(m["decision"]["id"], safe="")
        + "?revision="
        + m["decision"]["revision"]
    )
    witness = decision["record"]["content"]["referee_round"]
    assert witness["revision"] == report["proposal_sha"] and witness["verdict"] == "accept"
    assert set(witness["commitments"]) == {second["assessment"], receipts[0]["assessment"]}
    if related:
        assert any(r["id"] == related for r in m["relations"]), m["relations"]
    assert m["disposition"] == "available" and len(m["milestones"]) == 2, m
    assert any(
        x["id"] == mission_id for x in request("/api/v1/missions?disposition=available")["results"]
    )
    assert b"Two-pixel bound" in request("/missions/" + quote(mission_id, safe=""), raw=True)
    assert (
        "Done when"
        in request("/api/v1/missions/" + quote(mission_id, safe="") + "/brief", raw=True).decode()
    )

    home = request("/", raw=True)
    assert proposal["title"].encode() in home and b'href="/assistants"' in home
    board = request("/missions", raw=True)
    assert b'href="/missions?disposition=available"' in board and b'href="/assistants"' in board
    assert b'href="/work"' not in board and b"/collections?kind=gap" not in board
    guide = request("/assistants", raw=True)
    assert b"Copy task" in guide and b'href="/account/agents">Manage connections' in guide
    assert b"Leave both boxes unchecked for drafts" in guide
    for app, label in (("chatgpt", b"ChatGPT"), ("claude", b"Claude"), ("codex", b"Codex"),
                       ("claude-code", b"Claude Code"), ("other", b"Other apps")):
        path = "/assistants?app=" + app
        assert path.encode() in guide
        setup = request(path, raw=True)
        assert b"Add Atlas in " + label in setup and b"https://atlas.xeroth.ai/mcp" in setup
        assert b"Leave both boxes unchecked for drafts" in setup
        assert b"atlas_connection" in setup and b"<code>Start</code>" in setup and b'href="/account/agents"' in setup
    overview = request("/missions/" + quote(mission_id, safe=""), raw=True)
    assert overview.index(b"/assistant?milestone=m1") < overview.index(b"What is already known")
    handoff = request("/missions/" + quote(mission_id, safe="") + "/assistant?milestone=m1", raw=True)
    assert m["revision"].encode() in handoff and b"Two-pixel bound" in handoff
    assert b"The milestone count includes only accepted evidence" in board
    assert b"archived accepted evidence for" in overview
    for kind in m["milestones"][0]["evidence"]:
        params = urlencode(dict(record=mission_id, revision=m["revision"], milestone="m1", evidence_kind=kind))
        pack = request("/api/v1/task-pack?" + params)
        assert ("Pack fingerprint: " + pack["sha256"]).encode() in handoff
    assert b"Do not submit" in handoff and b"tell it to start" not in handoff

    act("join-mission", {"record": mission_id}, key=proposer)
    assert [c["credit"] for c in request("/api/v1/missions/" + quote(mission_id, safe=""))["crew"]] == [
        "Mission exercise proposer"
    ]

    argument = (
        "Normalize the nonzero profile u so its maximum is 1. For gains g in [1-e,1+e], "
        "0 <= e <= 1/2, the original maximizing pixel gives M = max(g_i u_i) >= 1-e, "
        "and every product is at most 1+e. Thus |g_i u_i/M - u_i| = u_i |g_i-M|/M "
        "<= 2e/(1-e) <= 4e at both pixels."
    )
    evidence = dict(
        target=mission_id,
        revision=m["revision"],
        mode="investigation",
        milestone="m1",
        evidence_kind="argument",
        title="Two-pixel gain bound",
        finding="Maximum absolute error is at most 4e.",
        method="Bound the denominator.",
        evidence="https://arxiv.org/abs/1904.10695v1",
        locator="Equation (2)",
        limits="Nonzero profiles and e at most 1/2.",
        next="Extend to n pixels.",
        assistance="Local integration exercise.",
        attachment1_text=argument,
        attachment1_purpose="explanation",
        builds_on=anchor["id"],
    )
    act("preview", {**evidence, "evidence_kind": "lean_proof"}, key=proposer, expected=422)
    act("preview", {**evidence, "evidence_kind": "experiment"}, key=proposer, expected=422)
    act("preview", {**evidence, "milestone": "m9"}, key=proposer, expected=422)
    ep = act("preview", evidence, key=proposer)
    milestone = ep["public_fields"]["milestone"]
    assert milestone["id"] == "m1" and milestone["evidence_kind"] == "argument"
    sub = act("submit", {**evidence, "preview": ep["preview"], "attest": "yes"}, key=proposer)
    item = next(x for x in request("/api/v1/desk/queue", key=editor)["results"] if x["id"] == sub["id"])
    assert request(item["files"][0], key=editor, raw=True).decode() == argument
    for i, referee in enumerate(assigned_pair(request, referees, sub["id"])):
        act(
            "assess",
            dict(
                draft=sub["id"],
                proposal_sha=item["nonce"],
                verdict="accept",
                review_milestone="m1",
                review_input_pack=milestone["pack"]["sha256"],
                reason=f"Local review {i}: checked the upper and lower bounds on M.",
                inspected="Written inequality in the attached explanation.",
            ),
            key=referee,
        )
    for _ in range(40):
        m = request("/api/v1/missions/" + quote(mission_id, safe=""))
        if m["milestones"][0]["state"] == "evidence accepted":
            break
        time.sleep(0.5)
    assert (
        m["milestones"][0]["state"] == "evidence accepted" and m["milestones"][1]["state"] == "open"
    ), m["milestones"]
    record = request(
        "/api/v1/records/" + quote(m["milestones"][0]["accepted_evidence"][0]["id"], safe="")
    )
    assert record["status"]["review"] == "editorially_reviewed", record["status"]
    assert any(
        r["id"] == anchor["id"] and r["type"] == "requires"
        for r in record["record"]["content"]["relations"]
    )

    # The editor's own milestone evidence cannot be accepted on its own assessment.
    own = act(
        "preview",
        {
            **evidence,
            "milestone": "m2",
            "evidence_kind": "argument",
            "title": "Own evidence",
            "attachment1_text": "",
            "attachment1_purpose": "",
        },
        key=editor,
    )
    own_draft = act(
        "submit",
        {
            **evidence,
            "milestone": "m2",
            "evidence_kind": "argument",
            "title": "Own evidence",
            "attachment1_text": "",
            "attachment1_purpose": "",
            "preview": own["preview"],
            "attest": "yes",
        },
        key=editor,
    )
    item = next(
        x for x in request("/api/v1/desk/queue", key=editor)["results"] if x["id"] == own_draft["id"]
    )
    self_assessed = act(
        "assess",
        {
            "draft": own_draft["id"],
            "proposal_sha": item["nonce"],
            "reason": "Mine.",
            "inspected": "Mine.",
        },
        key=editor,
    )
    act(
        "decide",
        {
            "draft": own_draft["id"],
            "proposal_sha": item["nonce"],
            "assessment": self_assessed["assessment"],
            "decision": "accepted",
            "reason": "Self.",
        },
        key=editor,
        expected=409,
    )
    act("withdraw", {"draft": own_draft["id"]}, key=editor)
    # Exercise the same HTTP form, two assessments and public read as a volunteer.
    path = "/api/v1/claim-checks?" + urlencode(dict(record=mission_id, revision=m["revision"]))
    claim = request(path)["claims"][0]
    assert "Exact recovery" in claim["statement"] and not claim["checks"]
    assert b"Check claim 1" in request(claim["submit_url"], key=proposer, raw=True)
    check = dict(target=mission_id, revision=m["revision"], mode="investigation",
                 title="Checking constant gain", task_type="claim_check", claim_number="1",
                 claim_outcome="qualifies", finding="Exact recovery requires nonzero maximum and positive gain.",
                 method="Cancel the positive common factor in numerator and denominator.",
                 limits="Only constant gain.", next="Compare unequal gains.",
                 evidence="https://arxiv.org/abs/1904.10695v1", locator="Equation (2)",
                 assistance="Local integration exercise.")
    check_preview = act("preview", check, key=proposer)
    submission = act("submit", dict(check, preview=check_preview["preview"], attest="yes"), key=proposer)
    for referee in assigned_pair(request, referees, submission["id"]):
        act("assess", dict(draft=submission["id"], proposal_sha=check_preview["preview"],
            verdict="accept", checked_claim="1", inspected="Constant gain statement",
            reason="The denominator is positive precisely under the supplied assumptions."), key=referee)
    for _ in range(60):
        results = request(path)["claims"][0]["checks"]
        if results:
            break
        time.sleep(0.25)
    assert results and results[0]["outcome"] == "qualifies", results
    act("leave-mission", {"record": mission_id}, key=proposer)
    assert request("/api/v1/missions/" + quote(mission_id, safe=""))["crew"] == []
    assert request("/questions", raw=True)  # redirects to /missions
    print(
        json.dumps(
            {
                "mission": mission_id,
                "milestone_evidence": m["milestones"][0]["accepted_evidence"][0]["id"],
            }
        )
    )
