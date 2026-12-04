"""Reconstruct the archived arithmetic witness and check its source and prior decision."""

import re

import json

from .passages import verify_passage
from .records import canonical, digest, parse


def verify_declaration(source, declaration):
    text = re.sub(r"--[^\n]*", "", source)
    match = re.search(r"\btheorem\s+[\w.]+\s+(.+?)\s*:=\s*by\s+sorry\b", text, re.S)
    if not match:
        raise ValueError("Cannot recover the fixed arithmetic declaration")
    rest, names, groups = match[1].strip(), {}, []

    def rename(expr):
        return re.sub(
            r"[A-Za-z_][A-Za-z_0-9]*",
            lambda m: names.get(m[0], m[0]),
            " ".join(expr.split()),
        )

    while rest.startswith("("):
        group = re.match(
            r"\(\s*([A-Za-z_][A-Za-z_0-9]*(?:\s+[A-Za-z_][A-Za-z_0-9]*)*)\s*:\s*([^()]+)\)\s*",
            rest,
        )
        if not group:
            raise ValueError("Cannot reconstruct arithmetic declaration binders")
        group_names, typ = group[1].split(), rename(group[2])
        for n in group_names:
            if n in names:
                raise ValueError("Duplicate binder")
            names[n] = "v" + str(len(names) + 1)
        groups.append("(" + " ".join(names[n] for n in group_names) + " : " + typ + ")")
        rest = rest[group.end() :]
    if not rest.startswith(":") or declaration != " ".join(
        ["theorem anonymous_target", *groups, ":", rename(rest[1:])]
    ):
        raise ValueError("Blind reading describes a different declaration")


def verify_worked(check, item):
    w = check["worked_instance"]
    read = check["blind_readback"]
    if (
        read["status"] != "read"
        or w["status"] != "verified"
        or w["declaration_sha256"] != read["declaration_sha256"]
    ):
        raise ValueError("Worked example does not match the anonymous declaration")
    verify_declaration(item["formal_challenge"]["source"], read["declaration"])
    rest = read["declaration"].removeprefix("theorem anonymous_target ")
    variables, predicates = {}, []
    while rest.startswith("("):
        match = re.match(r"\((v\d+(?: v\d+)*) : ([^()]+)\)\s*", rest)
        if not match:
            raise ValueError("Unrecognised arithmetic binder")
        names, typ = match.groups()
        if typ in ("Int", "Nat"):
            variables.update(dict.fromkeys(names.split(), typ))
        else:
            if not set(re.findall(r"\bv\d+\b", typ)) <= variables.keys():
                raise ValueError("Unsupported arithmetic premise")
            predicates.append("(" + typ + ")")
        rest = rest[match.end() :]
    values = w["values"]
    if (
        not rest.startswith(":")
        or not variables
        or len(variables) > 12
        or values != item["formal_challenge"].get("worked_values", [2] * len(variables))
        or len(values) != len(variables)
        or any(
            type(v) is not int or abs(v) > 1000000 or (t == "Nat" and v < 0)
            for v, t in zip(values, variables.values())
        )
    ):
        raise ValueError("Worked arithmetic inputs differ from the mission")
    binders = " ".join(f"({k} : {v})" for k, v in variables.items())
    head = (
        "import Std.Tactic\n\ntheorem AtlasWorked.assumptions : ∃ "
        + binders
        + ", "
        + " ∧ ".join(predicates + ["True"])
        + " := by\n"
    )
    witness = (
        "⟨"
        + ", ".join(
            [f"({v} : {t})" for v, t in zip(values, variables.values())] + ["by decide"]
        )
        + "⟩"
    )
    alternatives = "\n".join(
        "    | (" + t + "; done)"
        for t in ("rfl", "assumption", "decide", "simp", "omega", "simp_all", "grind")
    )
    sweep = (
        "  first\n"
        + alternatives
        + "\n    | (intros; first\n"
        + alternatives.replace("    |", "      |")
        + ")"
    )
    goal = read["declaration"].removeprefix("theorem anonymous_target")
    source = (
        head
        + "  fail_if_success\n    have candidate"
        + goal
        + " := by\n"
        + "\n".join("      " + line for line in sweep.splitlines())
        + "\n  exact "
        + witness
        + "\n"
    )
    receipt = w["receipt"]
    config = {
        "challenge_module": "Challenge",
        "solution_module": "Solution",
        "theorem_names": ["AtlasWorked.assumptions"],
        "definition_names": [],
        "permitted_axioms": ["propext", "Quot.sound", "Classical.choice"],
        "external_kernels": {"nanoda": ["/opt/lean/bin/nanoda_bin"]},
    }
    if receipt["config_sha256"] != digest(
        (json.dumps(config, separators=(",", ":")) + "\n").encode()
    ):
        raise ValueError("Worked kernel comparison policy changed")
    if (
        w["challenge"] != head + "  sorry\n"
        or w["solution"] != source
        or receipt["challenge_sha256"] != digest(w["challenge"].encode())
        or receipt["solution_sha256"] != digest(source.encode())
        or receipt["kernels"] != ["Lean", "Nanoda"]
        or receipt["toolchain_image"] != check["toolchain_image"]
        or receipt["theorem"] != "AtlasWorked.assumptions"
    ):
        raise ValueError("Worked witness or its kernel receipt changed")
    if "source_fidelity" in item:
        f = item["source_fidelity"]
        passage = f["receipt"]
        entry = verify_passage(passage)
        if (
            check.get("fidelity_sha256") != digest(canonical(passage))
            or f["sha256"] != check["fidelity_sha256"]
            or (f["paper"], f["file"], f["offset"], f["quote"])
            != (entry["paper"], entry["file"], passage["offset"], passage["quote"])
        ):
            raise ValueError("Original paper passage changed")


def verify_prior(db, qualification, content, replay):
    pin = qualification["mission"]
    if replay["target"] != pin or not any(
        edge["id"] == pin["id"] and edge["revision"] == pin["revision"]
        for edge in content["relations"]
    ):
        raise ValueError("Earned proof belongs to another mission")
    row = db.execute(
        """SELECT q.body,d.body FROM revisions q JOIN revisions d ON q.seq=d.seq AND d.kind='review_decision'
        AND json_extract(d.body,'$.content.target.id')=q.id AND json_extract(d.body,'$.content.target.revision')=q.revision
        WHERE q.id=? AND q.revision=? AND q.kind='question'""",
        (pin["id"], pin["revision"]),
    ).fetchall()
    if len(row) != 1:
        raise ValueError("Missing unique earlier decision for the formal mission")
    question, decision = (parse(x)["content"] for x in row[0])
    round_ = decision["referee_round"]
    opening = round_["proof_opening"]
    item = next(
        i for i in question["mission"]["milestones"] if i["id"] == replay["milestone"]
    )
    check = next(c for c in opening["checks"] if c["milestone"] == item["id"])
    verify_worked(check, item)
    source = item["source_fidelity"]
    expected = dict(
        mission=pin,
        opening_sha256=digest(canonical(opening["checks"])),
        source_sha256=source["sha256"],
        challenge_sha256=item["formal_challenge"]["sha256"],
        worked_proof_sha256=check["worked_instance"]["receipt"]["solution_sha256"],
    )
    if "prior_search" in check:
        search = check["prior_search"]
        names = [
            item["formal_challenge"]["theorem"],
            item["formal_challenge"]["theorem"].split(".")[-1],
            *item["formal_challenge"].get("search_names", []),
        ]
        if (
            not round_.get("prior_search_confirmed")
            or search["native_proof"] is not None
            or any(query["more"] for query in search["results"])
            or [q["query"] for q in search["results"]] != list(dict.fromkeys(names))
        ):
            raise ValueError("Missing earlier proof comparison")
        expected["declaration_sha256"] = check["blind_readback"]["declaration_sha256"]
        expected["prior_search_sha256"] = digest(canonical(search))
    if (
        qualification != expected
        or opening["sha256"] != expected["opening_sha256"]
        or not round_.get("fidelity_confirmed")
        or round_["verdict"] != "accept"
        or len(set(round_["commitments"])) != 2
        or not any(
            s["url"] == "https://arxiv.org/" + kind + "/" + source["paper"]
            for s in question["sources"]
            for kind in ("abs", "pdf", "src")
        )
        or item["formal_challenge"]["profile"] != "standard"
        or check["status"] != "closure_unestablished"
        or any(
            c["challenge_sha256"] != expected["challenge_sha256"]
            or c.get("automation", {}).get("status") != "unestablished"
            for c in replay["checks"]
        )
    ):
        raise ValueError("Proof does not meet its prior qualification")
