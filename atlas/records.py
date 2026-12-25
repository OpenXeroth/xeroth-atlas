"""Canonical public bytes, schema validation and exact dependency pins."""

import hashlib
import json
import re
from pathlib import Path
import uuid
from urllib.parse import urlsplit

import jsonschema

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 256 * 1024
HEX = re.compile("[a-f0-9]{64}")
SUPPORT = {
    "defines",
    "uses_definition",
    "formalizes",
    "interprets",
    "proves",
    "disproves",
    "reduces_to",
    "supports",
    "requires",
    "answers",
    "explores",
    "equivalent_to",
}
SCHEMAS = {
    p.stem: jsonschema.Draft202012Validator(
        json.loads(p.read_bytes()), format_checker=jsonschema.FormatChecker()
    )
    for p in (ROOT / "schemas").glob("*.json")
}


def check(schema, obj):
    error = next(SCHEMAS[schema].iter_errors(obj), None)
    if error:
        raise ValueError(f"{schema} {error.json_path}: {error.message[:240]}")


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON key " + key)
        result[key] = value
    return result


def parse(value):
    def reject(x):
        raise ValueError("Use a string for exact noninteger quantities: " + x)

    return json.loads(
        value, object_pairs_hook=unique, parse_float=reject, parse_constant=reject
    )


def canonical(obj):
    def exact(x):
        if isinstance(x, dict):
            for value in x.values():
                exact(value)
        elif isinstance(x, list):
            for value in x:
                exact(value)
        elif isinstance(x, float) or (isinstance(x, int) and abs(x) > 2**53 - 1):
            raise ValueError(
                "Use a string for exact quantities beyond the interoperable integer domain"
            )

    exact(obj)
    return json.dumps(
        obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def pin(r):
    return {"id": r["id"], "revision": r["revision"]}


def link(r, kind, role):
    return {**pin(r), "type": kind, "role": role}


def record(kind, id, content):
    payload = dict(schema_version="1.0", kind=kind, id=id, content=content)
    result = {**payload, "revision": digest(canonical(payload))}
    validate(result)
    return result


def validate(r):
    check("record", r)
    uuid.UUID(r["id"].rsplit(":", 1)[1])
    if len(canonical(r)) > LIMIT:
        raise ValueError("Record exceeds 256 KiB")
    if (
        digest(canonical({k: v for k, v in r.items() if k != "revision"}))
        != r["revision"]
    ):
        raise ValueError("Revision digest mismatch")
    if r["content"]["provenance"]["origin"] == "native_atlas":
        body = r["content"]["body"]
        if (
            body.lstrip().startswith(("[", "{"))
            or "\x00" in body
            or re.search(r"(?m)^(?:\s*[-+\d.eE]+[,\t]){2,}\s*[-+\d.eE]+\s*$", body)
        ):
            raise ValueError("Put numerical collections in an external archive")
    replay = r["content"].get("referee_round", {}).get("kernel_replay", {})
    for receipt in replay.get("checks", []):
        references = receipt.get("direct_references")
        if references and references.get("status") != "unavailable":
            for role in ("statement_definitions", "proof_theorems"):
                names = references[role]["names"]
                if names != sorted(names) or any(name.strip() != name for name in names):
                    raise ValueError("Noncanonical direct Lean references")
    milestone = r["content"].get("milestone", {})
    if "pack" in milestone:
        snapshot = milestone["pack"]
        packed = snapshot["body"]
        target = packed.get("target")
        if (
            packed.get("version") != "atlas.milestone-pack/1"
            or digest(canonical(packed)) != snapshot["sha256"]
            or packed.get("milestone") != milestone["id"]
            or packed.get("evidence_kind") != milestone["evidence_kind"]
            or not isinstance(target, dict)
            or not any(
                edge["type"] in ("explores", "answers")
                and {k: edge[k] for k in ("id", "revision")} == target
                for edge in r["content"]["relations"]
            )
        ):
            raise ValueError("Milestone task pack differs from its fixed inputs")
    for s in r["content"]["sources"] + r["content"]["artifacts"]:
        parts = urlsplit(s["url"])
        if not parts.hostname or parts.username or parts.password:
            raise ValueError("Invalid public source URL")
    for a in r["content"]["artifacts"]:
        if a["license"].lower() in {"unknown", "pending", "private"}:
            raise ValueError("Uncleared artifact")
    if r["kind"] == "evidence":
        target = r["content"]["target"]
        if not any(
            all(edge[k] == v for k, v in target.items())
            for edge in r["content"]["relations"]
            if edge["type"] in SUPPORT
        ):
            raise ValueError("Evidence must link its exact target")


def looks_tabular(text):
    """Recognize consecutive delimited records instead of counting commas across unrelated paragraphs."""
    count = width = 0
    for line in text.splitlines():
        # Commas inside a quoted CSV field do not introduce another column.
        cells = re.findall(r'(?:^|,)(?:"(?:[^"]|"")*"|[^",]*)', line)
        columns = len(cells) if line and len(line) <= 600 and "," in line else 0
        count = count + 1 if columns >= 3 and columns == width else 1
        width = columns
        if columns >= 3 and count >= 4:
            return True
    return False


def verify_artifact(meta, data):
    if len(data) != meta["bytes"] or digest(data) != meta["sha256"]:
        raise ValueError("Artifact digest mismatch")
    txt = data.decode("utf8")
    if len(data) > 2 * 1024 * 1024 or "\x00" in txt:
        raise ValueError("Only bounded UTF-8 mathematical artifacts")
    if re.search(
        r"(?m)^(?:\s*[-+\d.eE]+[,\t]){2,}\s*[-+\d.eE]+\s*$", txt
    ) or txt.lstrip().startswith("["):
        raise ValueError("Numerical collections belong in an external archive")
    if meta["purpose"] == "checker_receipt":
        receipt = parse(data)
        if isinstance(receipt, dict) and receipt.get("checker") in ("atlas.source-passage/1","atlas.source-passage/2"):
            from .passages import verify_passage
            verify_passage(receipt)
            return
        if isinstance(receipt, dict) and receipt.get("checker") == "atlas-numerical-evidence/1":
            from .numerical import check_receipt
            check_receipt(receipt)
            return
        if (
            isinstance(receipt, dict)
            and receipt.get("checker") == "xeroth-atlas-kernel/1"
        ):
            check("replay-receipt", receipt)
            return
        if not isinstance(receipt, dict) or set(receipt) - {
            "theorem",
            "theorem_id",
            "submission_id",
            "contributor",
            "accepted_at",
            "mathlib",
            "toolchain",
            "preamble",
            "statement",
            "solution_sha256",
        }:
            raise ValueError("Unexpected receipt fields")
    elif meta["purpose"] in ("calculation", "output"):
        # A program's saved output can arrive labelled as a calculation and is relabelled on acceptance,
        # so it is held to the rule it was admitted under. Its printed tables are not a dataset.
        if txt.lstrip().startswith("{"):
            raise ValueError("Structured collections require external references")
    elif meta["purpose"] == "explanation":
        if (
            txt.lstrip().startswith("{")
            or looks_tabular(txt)
        ):
            raise ValueError("Structured collections require external references")
    elif not re.search(
        r"(?m)^(import |(?:noncomputable )?(?:def|theorem|lemma) )", txt
    ):
        raise ValueError("Formal artifact lacks Lean source")


def bundle(path):
    path = Path(path)
    body = parse((path / "manifest.json").read_bytes())
    if (
        set(body) != {"schema_version", "changes", "observations"}
        or body["schema_version"] != "1.0"
    ):
        raise ValueError("Unknown publication format")
    changes = []
    for row in body["changes"]:
        if set(row) != {"record", "base", "status"}:
            raise ValueError("Unexpected change fields")
        revision = row["record"]
        if not HEX.fullmatch(revision) or (
            row["base"] is not None and not HEX.fullmatch(row["base"])
        ):
            raise ValueError("Invalid revision")
        data = (path / "records" / (revision + ".json")).read_bytes()
        r = parse(data)
        validate(r)
        if revision != r["revision"] or data != canonical(r):
            raise ValueError("Noncanonical envelope")
        check("status", row["status"])
        if row["status"]["origin"] != r["content"]["provenance"]["origin"]:
            raise ValueError("Invalid origin")
        for a in r["content"]["artifacts"]:
            verify_artifact(a, (path / "objects" / a["sha256"]).read_bytes())
        changes.append((row, r))
    for obs in body["observations"]:
        check("observation", obs)
    return body, changes


def write_bundle(path, changes, files, observations):
    path = Path(path)
    for d in ["records", "objects"]:
        (path / d).mkdir(exist_ok=True, parents=True)
    rows = []
    for r, status in changes:
        (path / "records" / (r["revision"] + ".json")).write_bytes(canonical(r))
        rows.append({"record": r["revision"], "base": None, "status": status})
    for data in files:
        (path / "objects" / digest(data)).write_bytes(data)
    (path / "manifest.json").write_text(
        json.dumps(
            {"schema_version": "1.0", "changes": rows, "observations": observations},
            indent=2,
        )
        + "\n"
    )
    bundle(path)


def status(origin, **kwargs):
    return {
        "origin": origin,
        "publication": "imported_public_record",
        "atlas_proof_check": "not_requested",
        "source_correspondence": "not_reviewed",
        "review": "unreviewed",
        "novelty": "not_assessed",
        **kwargs,
    }
