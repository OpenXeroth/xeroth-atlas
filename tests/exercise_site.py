"""Exercise review and recover its real archived output in a disposable Atlas deployment."""

import json
from pathlib import Path
import re
import sqlite3
import tempfile
from urllib.error import HTTPError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from rehearse import assigned_pair, local_roles  # noqa: E402
from atlas.archive import restore  # noqa: E402
from atlas.records import canonical, digest  # noqa: E402


def run(base, state, key, publisher):
    headers = {
        "User-Agent": "XerothAtlas-Integration/0.1 (+https://atlas.xeroth.ai)",
        "accept": "application/json",
        "Origin": base,
    }
    headers["x-atlas-preview"] = key

    def request(path, form=None, key=None, expected=200, raw=False, override=None):
        h = headers.copy()
        if key:
            h["Authorization"] = "Bearer " + key
        h.update(override or {})
        req = Request(
            base + path,
            headers=h,
            data=urlencode(form).encode() if form is not None else None,
        )
        try:
            with urlopen(req, timeout=30) as r:
                data = r.read()
                if r.status != expected:
                    raise AssertionError((path, r.status, expected))
        except HTTPError as e:
            data = e.read()
            if e.code != expected:
                raise AssertionError((path, e.code, expected, data[:400])) from e
        return data if raw else json.loads(data)

    for p in [
        "/",
        "/explore",
        "/questions",
        "/proofs",
        "/governance",
        "/downloads",
        "/missions/new",
        "/contribute",
    ]:
        request(p, raw=True)
    # Following the old citation must retain the snapshot, even when it is invalid.
    request("/collections/1904.10695?record=claims%2Fc003&snapshot=invalid", expected=400, raw=True)
    initial = request("/api/v1/questions")
    q = initial["results"][0]

    def known(path):
        """Whether the site has this address, whatever it answers."""
        names = {"id": quote(q["id"].rsplit(":", 1)[1] if "/proof-" in path else q["id"], safe=""), "revision": q["revision"], "sha256": "0" * 64, "slug": "2606.27014", "name": "formal-statement"}
        try:
            with urlopen(Request(base + re.sub(r"\{(\w+)\}", lambda m: names[m[1]], path), headers=headers), timeout=30) as r:
                said = r.read()
        except HTTPError as e:
            said = e.read()
        return b"Unknown public resource" not in said and b"Unknown API route" not in said

    described = json.loads((ROOT / "site/assets/openapi.json").read_bytes())["paths"]
    missing = [path for path, verbs in described.items() if "get" in verbs and not known(path)]
    assert not missing, f"The published description names addresses that the site does not have: {missing}"

    def act(path, d, **kw):
        return request("/actions/" + path, d, **kw)

    credit = "Atlas integration exercise"
    user = act("register", {"credit": credit})["personal_key"]
    reviewer, referees = local_roles(state, act, request)

    def seal(draft, nonce, verdict="accept"):
        for i, referee in enumerate(assigned_pair(request, referees, draft)):
            act(
                "assess",
                dict(
                    draft=draft,
                    proposal_sha=nonce,
                    verdict=verdict,
                    inspected=d["locator"],
                    reason=f"Local review {i}: checked the two gains.",
                ),
                key=referee,
            )

    d = dict(
        target=q["id"],
        revision=q["revision"],
        title="Gain variation in a flat two-pixel profile",
        finding="A flat reference with gains 1 and 2 gives normalized amplitudes 1/2 and 1.",
        method="Apply elementwise scaling and normalize by the largest amplitude.",
        limits="Two pixels and nonzero gains.",
        next="Derive a bound uniform over all finite nonnegative profiles.",
        assistance="Codex development exercise. The reviewer is the same operator.",
        evidence="https://arxiv.org/abs/1904.10695v1",
        locator="Section 1, Equation (2), PDF page 3",
        contact="private-fixture@example.invalid",
        attachment1_text="For a unit reference, the maximum observed amplitude is two. Dividing each entry by two gives one half and one.",
        attachment1_purpose="explanation",
    )
    preview = act("preview", d, key=user)
    assert "contact" not in preview["public_fields"]
    assert preview["public_fields"]["artifacts"][0]["sha256"] == digest(d["attachment1_text"].encode())
    for disguised in [
        "1,2,3\n4,5,6",
        "[[1,2,3]]",
        "PK\x03\x04\0",
        '{"observations":[1,2,3]}',
    ]:
        print("Mutation: submitted explanation", repr(disguised), flush=True)
        act("preview", {**d, "attachment1_text": disguised}, key=user, expected=422)
    act("preview", {**d, "finding": "0,1,2\n3,4,5"}, key=user, expected=422)
    act(
        "submit",
        {
            **d,
            "finding": "Changed since preview",
            "preview": preview["preview"],
            "attest": "yes",
        },
        key=user,
        expected=422,
    )
    payload = {**d, "preview": preview["preview"], "attest": "yes"}
    draft = act("submit", payload, key=user)
    assert draft["id"] == act("submit", payload, key=user)["id"]
    act(
        "decide",
        {"draft": draft["id"], "decision": "accepted", "reason": "self check"},
        key=user,
        expected=403,
    )
    selection = dict(
        record=q["id"],
        revision=q["revision"],
        previous=q.get("question_review_revision") or "",
        disposition="available",
        reason="A finite example can test the normalization.",
        inspected=d["locator"],
    )
    act("review-question", selection, key=user, expected=403)
    selected = act("review-question", selection, key=reviewer)
    assert act("review-question", selection, key=reviewer) == selected
    act(
        "review-question",
        {**selection, "disposition": "parked"},
        key=reviewer,
        expected=409,
    )
    board = request("/api/v1/questions?disposition=available")
    assert any(row["id"] == q["id"] for row in board["results"])
    assert request("/api/v1/questions?snapshot=" + str(initial["snapshot"]))["results"][0] == q
    assert b"Publish question review" in request("/review-desk", key=reviewer, raw=True)
    early = act(
        "assess", dict(draft=draft["id"], reason="Editor alone.", inspected=d["locator"]), key=reviewer
    )
    act(
        "decide",
        dict(
            draft=draft["id"],
            proposal_sha=preview["preview"],
            assessment=early["assessment"],
            decision="accepted",
            reason="Missing pair.",
        ),
        key=reviewer,
        expected=409,
    )
    seal(draft["id"], preview["preview"])
    assessed = act(
        "assess",
        dict(
            draft=draft["id"],
            reason="Direct substitution reproduces the two amplitudes.",
            inspected=d["locator"],
        ),
        key=reviewer,
    )
    decision = dict(
        draft=draft["id"],
        decision="accepted",
        proposal_sha=preview["preview"],
        assessment=assessed["assessment"],
        previous_question_review=selected["record"]["revision"],
        disposition="narrowed",
        reason="Accept the finite calculation for these two gains.",
    )
    act("decide", {**decision, "assessment": "stale"}, key=reviewer, expected=409)
    act(
        "decide",
        {**decision, "previous_question_review": ""},
        key=reviewer,
        expected=409,
    )
    result = act(
        "decide",
        decision,
        key=reviewer,
    )

    brief = request("/api/v1/questions/" + quote(q["id"]) + "/brief")
    assert brief["status"]["question_disposition"] == "narrowed"
    assert brief["question_review"]["id"] == selected["record"]["id"]
    decision_revision = brief["question_review"]["revision"]
    assert decision_revision != selected["record"]["revision"] and decision_revision in brief["markdown"]
    # The acceptance and the decision on the question it settled are two records of one review.
    pages = [request("/contributors/" + quote(f"Local exercise referee {i}"), raw=True).decode() for i in range(3)]
    listed = [p.split("Completed reviews", 1)[1].split("</ul>")[0].count("<li>") for p in pages if "Completed reviews" in p]
    assert listed == [1, 1], listed
    assert (
        request("/api/v1/questions?disposition=available&snapshot=" + str(board["snapshot"]))["results"]
        == board["results"]
    )

    def correct(target):
        patch = {
            **d,
            "mode": "correction",
            "title": "Clarify the normalization convention",
            "target": target["id"],
            "revision": target["revision"],
        }
        pre = act("preview", patch, key=user)
        received = act("submit", {**patch, "preview": pre["preview"], "attest": "yes"}, key=user)
        seal(received["id"], pre["preview"])
        act(
            "assess",
            dict(
                draft=received["id"],
                reason="The gain range is explicit.",
                inspected=d["locator"],
            ),
            key=reviewer,
        )
        return act(
            "decide",
            dict(
                draft=received["id"],
                decision="accepted",
                reason="Clarifies the units and normalization.",
            ),
            key=reviewer,
        )["record"]

    edit_fields = {**d, "title": "Revision exercise"}
    pre = act("preview", edit_fields, key=user)
    edit = act("submit", {**edit_fields, "preview": pre["preview"], "attest": "yes"}, key=user)
    seal(edit["id"], pre["preview"], "reject")
    act(
        "decide",
        dict(
            draft=edit["id"],
            decision="revision requested",
            reason="Specify positive gains",
        ),
        key=reviewer,
    )
    edit_fields.update(
        revise=edit["id"],
        previous=pre["preview"],
        limits="Both gains must be positive.",
    )
    revised = act("preview", edit_fields, key=user)
    acknowledged = act(
        "submit",
        {**edit_fields, "preview": revised["preview"], "attest": "yes"},
        key=user,
    )
    assert acknowledged["id"] == edit["id"] and acknowledged["status"] == "received"
    act("withdraw", dict(draft=edit["id"]), key=user)
    first_correction = correct(result["record"])
    second_correction = correct(first_correction)
    assert (
        first_correction["id"] == second_correction["id"]
        and first_correction["revision"] != second_correction["revision"]
    )
    historical = request(
        "/api/v1/records/" + quote(first_correction["id"]) + "/revisions/" + first_correction["revision"]
    )
    assert historical["record"]["revision"] == first_correction["revision"]
    question = "/api/v1/questions/" + quote(q["id"])
    package = request(question + "/package?captain=steward")
    claimed = package.pop("package_sha256")
    assert digest(canonical(package)) == claimed
    assert package["state"] == "prepared"
    for captain in ("steward", "contributor"):
        act(
            "mission",
            dict(record=q["id"], revision=q["revision"], captain=captain),
            key=user,
            expected=410,
        )
    public = package["related_public_targets"][0]
    linked = act(
        "mission",
        dict(
            record=q["id"],
            revision=q["revision"],
            captain="existing",
            target=public["theorem_id"],
            environment=public["environment"]["mathlib"],
        ),
        key=user,
    )
    assert request("/api/v1/missions/" + linked["id"])["target"] == public["theorem_id"]
    mission_form = dict(record=q["id"], revision=q["revision"], captain="existing")
    act(
        "mission",
        {**mission_form, "mission": "https://example.org/missions/invalid"},
        key=user,
        expected=422,
    )
    native_url = "https://atlas.xeroth.ai/missions/" + quote(q["id"], safe="")
    mission_link = act("mission", {**mission_form, "mission": native_url}, key=user)
    view = request("/api/v1/missions/" + mission_link["id"])
    assert view["mission"] == native_url and view["public_theorem"] is None
    association = request("/api/v1/records/" + quote(view["association"]["id"]))
    source = association["record"]["content"]["public_mission"]
    assert source["url"] == native_url and source["revision"] == q["revision"]
    assert source["observed_at"]
    assert act("mission", {**mission_form, "mission": native_url}, key=user)["id"] == mission_link["id"]
    request("/internal/flush", {}, key=publisher)
    r = request("/api/v1/records/" + quote(result["record"]["id"], safe=""))
    assert (
        r["record"]["content"]["authors"][0]["name"] == credit
        and r["checkpoint"]["archived"] >= r["recorded_publication"]
    )

    desk = request("/contribute", raw=True, key=user)
    assert b"Open your credited publication" in desk and result["record"]["revision"].encode() in desk
    assert ("/releases/" + result["publication"] + "/manifest.json").encode() in desk

    class Reader:
        def get(self, key):
            return request("/" + key, raw=True)

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "restored.sqlite"
        restore(Reader(), path)
        with sqlite3.connect(path) as db:
            row = db.execute(
                "SELECT json_extract(status,'$.question_disposition'),json_extract(body,'$.content.target.revision') FROM revisions WHERE revision=?",
                (decision_revision,),
            ).fetchone()
            assert row == ("narrowed", q["revision"])
        restored = path.read_bytes()
        assert (
            credit.encode() in restored
            and d["contact"].encode() not in restored
            and user.encode() not in restored
            and reviewer.encode() not in restored
        )
    print(
        "Accepted preview, exact credited revision, source pins, privacy, idempotence and independent archive restore passed:",
        result["publication"],
    )
