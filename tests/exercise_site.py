"""Exercise review and recover its real archived output in a disposable Atlas deployment."""

import argparse
import json
from pathlib import Path
import secrets
import sqlite3
import subprocess
import tempfile
from urllib.error import HTTPError
from urllib.parse import urlencode, quote, urlsplit
from urllib.request import Request, urlopen
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))
from native_operator import call as native_call  # noqa: E402
from atlas.archive import restore  # noqa: E402
from atlas.records import canonical, digest  # noqa: E402


def run(args):
    base = args.origin.rstrip("/")
    secrets_cfg = (
        json.loads(Path(args.secrets).read_text())
        if args.secrets
        else {
            "PUBLISHER_KEY": (ROOT / "site/.dev.vars")
            .read_text()
            .strip()
            .split("=", 1)[1]
        }
    )
    hostname = urlsplit(base).hostname
    if hostname not in {"localhost", "127.0.0.1"} and not hostname.startswith(
        "xeroth-atlas-preview."
    ):
        raise ValueError(
            "Use the preview or a disposable local instance for test contributions"
        )
    headers = {
        "User-Agent": "XerothAtlas-Integration/0.1 (+https://atlas.xeroth.ai)",
        "accept": "application/json",
        "Origin": base,
    }
    if "PREVIEW_KEY" in secrets_cfg:
        headers["x-atlas-preview"] = secrets_cfg["PREVIEW_KEY"]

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
    initial = request("/api/v1/questions")
    q = initial["results"][0]

    def act(path, d, **kw):
        return request("/actions/" + path, d, **kw)

    credit = "Atlas integration exercise"
    user = act("register", {"credit": credit})["personal_key"]
    reviewer = secrets.token_hex(32)
    import uuid

    config = str(Path(args.config).resolve())
    wrangler = str(ROOT / "site/node_modules/.bin/wrangler")
    if "STORE_ADMIN_KEY" in secrets_cfg:
        reviewer = act("register", {"credit": "Atlas preview test operator"})[
            "personal_key"
        ]
        account = request("/api/v1/account", key=reviewer)
        native_call(
            config,
            "role",
            {
                "account": account["id"],
                "role": "editor",
                "reason": "Disposable preview integration exercise",
            },
        )
    else:
        statement = f"INSERT INTO desk_accounts(id,credit,key_hash,role) VALUES('{uuid.uuid4()}','Atlas test operator','{digest(reviewer.encode())}','editor')"
        subprocess.run(
            [
                wrangler,
                "--config",
                config,
                "d1",
                "execute",
                "DB",
                "--local" if hostname in {"localhost", "127.0.0.1"} else "--remote",
                "--command",
                statement,
            ],
            cwd=ROOT / "site",
            check=True,
            capture_output=True,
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
    assert preview["public_fields"]["artifacts"][0]["sha256"] == digest(
        d["attachment1_text"].encode()
    )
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
    assert (
        request("/api/v1/questions?snapshot=" + str(initial["snapshot"]))["results"][0]
        == q
    )
    assert b"Publish question review" in request("/review-desk", key=reviewer, raw=True)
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
    assert (
        decision_revision != selected["record"]["revision"]
        and decision_revision in brief["markdown"]
    )
    assert (
        request(
            "/api/v1/questions?disposition=available&snapshot=" + str(board["snapshot"])
        )["results"]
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
        received = act(
            "submit", {**patch, "preview": pre["preview"], "attest": "yes"}, key=user
        )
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
    edit = act(
        "submit", {**edit_fields, "preview": pre["preview"], "attest": "yes"}, key=user
    )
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
        "/api/v1/records/"
        + quote(first_correction["id"])
        + "/revisions/"
        + first_correction["revision"]
    )
    assert historical["record"]["revision"] == first_correction["revision"]
    question = "/api/v1/questions/" + quote(q["id"])
    package = request(question + "/package?captain=steward")
    claimed = package.pop("package_sha256")
    assert digest(canonical(package)) == claimed
    steward = act(
        "mission",
        dict(record=q["id"], revision=q["revision"], captain="steward"),
        key=user,
    )
    act("accept-stewardship", dict(request=steward["id"]), key=user, expected=403)
    assert (
        act("accept-stewardship", dict(request=steward["id"]), key=reviewer)["state"]
        == "steward accepted"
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
    if args.secrets:
        public_url = "https://prove2.me/missions/Transmission_matrix_of_scattering_media_beyond_the_memory_effect_%28Hofer%2C_Brasselet%2C_2019%29"
        mission_link = act("mission", {**mission_form, "mission": public_url}, key=user)
        view = request("/api/v1/missions/" + mission_link["id"])
        assert view["mission"] == public_url and view["public_theorem"] is None
        association = request("/api/v1/records/" + quote(view["association"]["id"]))
        assert association["record"]["content"]["public_mission"]["url"] == public_url
    request("/internal/flush", {}, key=secrets_cfg["PUBLISHER_KEY"])
    r = request("/api/v1/records/" + quote(result["record"]["id"], safe=""))
    assert (
        r["record"]["content"]["authors"][0]["name"] == credit
        and r["checkpoint"]["archived"] >= r["recorded_publication"]
    )

    desk = request("/contribute", raw=True, key=user)
    assert (
        b"Open your credited publication" in desk
        and result["record"]["revision"].encode() in desk
    )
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


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--origin", default="http://localhost:8793")
    p.add_argument("--secrets")
    p.add_argument("--config", default=str(ROOT / "site/wrangler.json"))
    run(p.parse_args())
