"""Convert selected mathematical records without exporting an Aether checkout."""

import json
from pathlib import Path
import re
import subprocess
from .formalpedia import RAW, fetch, identity
from .records import ROOT, digest, link, pin, record, status, write_bundle


def take(url):
    with fetch(url) as f:
        data = f.read(2 * 1024 * 1024 + 1)
    if len(data) > 2 * 1024 * 1024:
        raise ValueError("Artifact too large for this path")
    return data


def meta(data, purpose, url, license):
    return dict(
        purpose=purpose,
        url=url,
        bytes=len(data),
        sha256=digest(data),
        license=license,
        media_type="application/json" if purpose == "checker_receipt" else "text/plain",
    )


def content(origin, snapshot, locator, title, body, field, license):
    return dict(
        created_at=None,
        title=title,
        body=body,
        authors=[],
        contributors=[],
        sources=[],
        relations=[],
        artifacts=[],
        field=field,
        licensing=license,
        supersedes=[],
        provenance=dict(
            origin=origin,
            snapshot=snapshot,
            locator=locator,
            tool_version="xeroth-atlas/0.1",
            assistance="Codex prepared the Atlas conversion. Upstream assistance is unrecorded.",
        ),
    )


def citation(url, version, locator, correspondence="not_reviewed"):
    return dict(
        url=url, version=version, locator=locator, correspondence=correspondence
    )


def formal_records(row, env, snapshot, field="Formalpedia", with_bytes=False):
    """The same projection supports stand-alone imports, optics migration and catalogue reads."""
    stamp = row["created_at"]
    origin = "imported_formalpedia"
    kind = "definition" if row["status"] == "Definition" else "statement"
    url = RAW + "/" + snapshot + "/"
    formal = dict(
        theorem_id=row["id"],
        theorem_name=row["theorem_name"],
        environment=dict(mathlib=env["mathlib_rev"], toolchain=env["toolchain"]),
        statement_url=url + row["statement_path"],
    )
    c = content(
        origin,
        snapshot,
        row["statement_path"],
        row["title"] or row["theorem_name"],
        row["source"] or row["theorem_name"],
        field,
        "Apache-2.0",
    )
    c.update(
        created_at=stamp,
        formal=formal,
        authors=[dict(name=row["author"] or "Unknown", role="formal statement")],
        sources=[citation(row["url"], env["mathlib_rev"], row["theorem_name"])],
    )
    files = []
    if with_bytes:
        raw = take(formal["statement_url"])
        if row["url"].encode() not in raw.split(b"\n\n", 1)[0]:
            raise ValueError("Statement header identity mismatch")
        c["artifacts"] = [
            meta(
                raw,
                "definition" if kind == "definition" else "formal_statement",
                formal["statement_url"],
                "Apache-2.0",
            )
        ]
        files.append(raw)
        header = raw.split(b"-- statement:\n", 1)
        if len(header) == 2:
            desc = header[1].split(b"-- source:", 1)[0].split(b"\n\n", 1)[0]
            c["body"] = (
                "\n".join(
                    re.sub(r"^--\s?", "", line).strip()
                    for line in desc.decode().splitlines()
                ).strip()
                or c["body"]
            )
    if kind == "definition":
        c.update(
            notation=row["theorem_name"],
            conventions="See the exact exported Lean declaration and its imports.",
        )
    else:
        c.update(
            assumptions=["The hypotheses in the linked Lean declaration."],
            conclusion=row["theorem_name"],
            regime=env["mathlib_rev"],
        )
    r = record(kind, identity(kind, "prove2me", env["mathlib_rev"], row["id"]), c)
    out = [(r, status(origin))]
    for sol in row["solutions"]:
        p = content(
            origin,
            snapshot,
            sol["path"],
            "Formal submission for " + r["content"]["title"],
            f"{sol['proof_type']} · {sol['status']}",
            field,
            "Apache-2.0",
        )
        p.update(
            created_at=sol["created_at"],
            authors=[dict(role="proof", name=sol["author"] or "Unknown")],
            sources=[citation(sol["url"], snapshot, sol["path"])],
            submission=dict(
                id=sol["id"],
                author=sol["author"] or "Unknown",
                url=sol["url"],
                solution_sha256=sol["sha256"],
                **({"exported_sha256": sol["exported_sha256"]} if "exported_sha256" in sol else {}),
            ),
            formal=formal,
            target=pin(r),
            method="Prove2Me " + sol["proof_type"],
            outcome=sol["status"],
            limits="Upstream acceptance applies to the selected submission in its recorded environment. Atlas replay and source correspondence are separate.",
        )
        rel = (
            "reduces_to"
            if "SKETCH" in sol["status"]
            else "disproves"
            if sol["proof_type"] == "disprove"
            else "proves"
        )
        p["relations"] = [link(r, rel, "exact formal target")]
        if with_bytes:
            raw = take(url + sol["path"])
            header, _, source = raw.partition(b"\n\n")
            if sol["url"].encode() not in header or digest(source) != sol.get("exported_sha256", sol["sha256"]):
                raise ValueError("Submission bytes do not match the accepted source")
            files.append(raw)
            p["artifacts"] = [meta(raw, "proof", url + sol["path"], "Apache-2.0")]
        evidence = record(
            "evidence",
            identity(
                "evidence",
                "prove2me",
                env["mathlib_rev"],
                row["id"],
                sol["id"],
                sol["sha256"],
            ),
            p,
        )
        out.append((evidence, status(origin)))
    return out, files


def candidate(parent, brief):
    a = parent["content"].get("annotation")
    if not a or not a["first_test"].strip():
        return None
    c = content(
        "native_atlas",
        parent["revision"],
        a["rule"],
        a["question"],
        a["rationale"],
        parent["content"]["field"],
        "CC-BY-4.0",
    )
    c.update(
        opportunity={**brief, "first_action": a["first_test"]},
        sources=parent["content"]["sources"],
        relations=[link(parent, "explores", "assumption and proposed adjacent regime")],
    )
    return record(
        "question",
        identity(
            "question", a["rule"], parent["id"], parent["revision"], a["question"]
        ),
        c,
    )


def generate(source, manifest_path, destination):
    config = json.loads(Path(manifest_path).read_bytes())
    commit = config["aether_commit"]
    snap = config["formalpedia_snapshot"]

    def git(path):
        return subprocess.check_output(
            ["git", "-C", str(source), "show", f"{commit}:{path}"]
        )

    prefix = config["paper_directory"] + "/"

    def fields(raw):
        return dict(
            line.split(": ", 1)
            for line in raw.decode().split("--- quote")[0].splitlines()
            if ": " in line
        )

    input_digests = {}

    def read(path):
        data = git(prefix + path)
        input_digests[prefix + path] = digest(data)
        return data

    proof = fields(read("results/p001.txt"))
    claim = read("claims/c003.txt")
    if not proof["support_digests"].endswith("@" + digest(claim)):
        raise ValueError("Source dependency changed")
    claim = fields(claim)
    receipt = read(proof["replay_bundle"] + "/receipt.json")
    info = json.loads(receipt)
    solution = read(proof["replay_bundle"] + "/Solution.lean")
    if (
        digest(receipt) != proof["receipt_digest"]
        or digest(solution) != info["solution_sha256"]
    ):
        raise ValueError("Retained proof evidence changed")
    row = json.loads((ROOT / "examples/upstream/optics.json").read_bytes())
    if info["theorem_id"] != row["id"] or info["theorem"] != row["theorem_name"]:
        raise ValueError("Ambiguous imported target")
    env = config["environments"][row["env"]]
    if (info["mathlib"], info["toolchain"]) != (env["mathlib_rev"], env["toolchain"]):
        raise ValueError("Environment changed")
    records, assets = formal_records(row, env, snap, "Mathematical optics", True)
    target = records[0][0]
    returned = next(
        r
        for r, _ in records[1:]
        if r["content"]["submission"]["id"] == info["submission_id"]
    )
    if returned["content"]["submission"]["solution_sha256"] != digest(solution):
        raise ValueError("Upstream and historical proof disagree")
    paper = "https://arxiv.org/abs/1904.10695v1"
    optics = "https://aether.xeroth.ai/proofs/1904.10695/p001"

    def migrated(kind, key, title, body, **kw):
        c = content(
            "migrated_aether",
            commit,
            prefix + key,
            title,
            body,
            "Mathematical optics",
            "CC-BY-4.0",
        )
        c.update(sources=[citation(paper, "1904.10695v1", claim["location"])], **kw)
        return record(kind, identity(kind, "aether", prefix + key), c)

    source_r = migrated(
        "source",
        "paper",
        "Hofer and Brasselet on transmission-matrix imaging",
        "The source for the reference-amplitude claim is the discussion of Equation (2).",
        citation="Hofer and Brasselet, Manipulating the transmission matrix of scattering media for nonlinear imaging beyond the memory effect",
        version=claim["paper"],
        authors=[
            {"role": "scientific author", "name": n}
            for n in ["Matthias Hofer", "Sophie Brasselet"]
        ],
    )
    printed = migrated(
        "statement",
        "claims/c003.txt",
        "Reference amplitude as reported in Equation (2)",
        claim["statement"],
        assumptions=[claim["premises"]],
        regime=claim["regime"],
        conclusion="A common spatial scale factor permits recovery by maximum normalization.",
        relations=[link(source_r, "states", claim["location"])],
        legacy_aliases=["/papers/1904.10695v1/claims/c003"],
    )
    replay = take(optics + "/Replay.lean")
    if digest(replay) != proof["replay_digest"]:
        raise ValueError("Historical replay input changed")
    definition = take(
        RAW
        + "/"
        + snap
        + "/envs/"
        + row["env"]
        + "/Definitions/Def_Arxiv1904_10695_Basic.lean"
    )
    evidence = migrated(
        "evidence",
        "results/p001.txt",
        proof["title"],
        proof["note"],
        target=pin(target),
        formal=target["content"]["formal"],
        method="Historical Aether kernel replay",
        outcome="Recorded Aether replay succeeded",
        limits="Applies to the explicit formal hypotheses. Independent source review remains separate.",
        historical_replay=dict(
            state="replayed_by_aether",
            receipt_sha256=digest(receipt),
            input_sha256=digest(replay),
        ),
        contributors=[{"name": info["contributor"], "role": "proof"}],
        submission=returned["content"]["submission"],
        artifacts=[
            meta(
                receipt,
                "checker_receipt",
                optics + "/platform-receipt.json",
                "Apache-2.0",
            ),
            meta(replay, "replay_input", optics + "/Replay.lean", "Apache-2.0"),
            meta(
                definition,
                "definition",
                RAW
                + "/"
                + snap
                + "/envs/"
                + row["env"]
                + "/Definitions/Def_Arxiv1904_10695_Basic.lean",
                "Apache-2.0",
            ),
        ],
        relations=[
            link(target, "proves", "exact retained target"),
            link(returned, "requires", "selected accepted solution"),
        ],
        legacy_aliases=["/proofs/1904.10695/p001"],
    )
    interpretation = migrated(
        "interpretation",
        "formal/FIX.md",
        "Equal mean intensity does not imply a constant column amplitude",
        "With rows (1, 0) and (1, 0), both input modes have mean output intensity 1/2. The two column mean amplitudes are 1 and 0. A flat nonzero reference therefore yields a nonflat recovered profile.",
        scope="Finite transmission matrices. The first amplitude identity holds separately for every column.",
        limits="The example concerns logical sufficiency. It does not measure the homogeneity of any experimental medium.",
        relations=[
            link(printed, "interprets", "printed justification"),
            link(target, "interprets", "additional formal premise"),
        ],
        annotation=dict(
            rule="restrictive_assumption",
            question="How sensitive is the normalized reference profile to a nearly constant column mean amplitude?",
            rationale="The formal result needs exact homogeneity. The retained counterexample excludes the unrestricted case.",
            first_test="For two nonzero columns with gains in [1−ε,1+ε], maximize the absolute error after maximum normalization.",
        ),
    )
    fix = read("formal/FIX.md")
    if b"counterexample" not in fix and b"2\xc3\x972" not in fix:
        raise ValueError("Historical interpretation needs review")
    q = candidate(interpretation, config["question"])
    records.extend(
        [
            (
                r,
                status(
                    "migrated_aether",
                    source_correspondence="qualified"
                    if r == interpretation
                    else "not_reviewed",
                ),
            )
            for r in (source_r, printed, evidence, interpretation)
        ]
    )
    records.append(
        (
            q,
            status(
                "native_atlas",
                publication="published_contribution",
                question_disposition="candidate",
            ),
        )
    )

    def obs(r, row):
        return dict(
            target=pin(r),
            observed_at=config["observed_at"],
            source_generated_at=config["generated_at"],
            last_success_at=config["observed_at"],
            source=row["url"],
            raw_status=row["status"],
            availability="observed",
            snapshot=snap,
        )

    write_bundle(
        destination / "optics",
        records,
        assets + [receipt, replay, definition],
        [obs(target, row)],
    )
    independent = json.loads((ROOT / "examples/upstream/algebra.json").read_bytes())
    alg, files = formal_records(
        independent,
        config["environments"][independent["env"]],
        snap,
        "Abstract algebra",
        True,
    )
    write_bundle(destination / "formalpedia", alg, files, [obs(alg[0][0], independent)])
    report = {
        "input_commit": commit,
        "inputs": input_digests,
        "outputs": [
            {**pin(r), "source": r["content"]["provenance"]["locator"]}
            for r, _ in records + alg
        ],
        "unresolved": [
            "The historical review basis is unknown. The source justification and formal premise differ.",
            "Novelty of the approximate-homogeneity question has not been established.",
        ],
        "excluded": [
            "Full paper text, empirical inputs and unrelated paper claims",
            "Private proposal and account state",
        ],
    }
    (destination / "migration-result.json").write_text(
        json.dumps(report, indent=2) + "\n"
    )
    return report
