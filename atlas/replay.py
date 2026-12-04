"""Prepare the consumed proof closure and check it in a credential-free Lean container."""

import json
import re
import sqlite3
import zlib
from pathlib import Path
from .examples import take
from .formalpedia import RAW
from .records import bundle, canonical, digest, pin, verify_artifact

IMPORT = re.compile(r"^\s*import\s+([\w.]+(?:\s+[\w.]+)*)\s*$")
MODULE = re.compile(r"(?:Theorems\.(?:hex_[0-9a-f]{2}\.hex_[0-9a-f]{2}\.)?Thm_|Definitions\.(?:hex_[0-9a-f]{2}\.hex_[0-9a-f]{2}\.)?Def_)[\w.]+")


def imports(text):
    modules = []
    for line in text.splitlines():
        if line.lstrip().startswith("import "):
            found = IMPORT.fullmatch(line.split("--", 1)[0].strip())
            if not found:
                raise ValueError("Unsupported import syntax")
            modules.extend(found[1].split())
    return modules


def main(args):
    from .kernel import check_plan

    changes = bundle(Path(args.bundle))[1]
    record = next((r for _, r in changes if r["id"] == args.evidence), None)
    if not record or record["kind"] != "evidence":
        raise ValueError("Unknown evidence")
    c = record["content"]
    env = c["formal"]["environment"]
    if env["mathlib"] != args.environment:
        raise ValueError("Environment identity mismatch")
    root = Path(args.output)
    root.mkdir(parents=True, exist_ok=True)
    assets = Path(args.bundle) / "objects"
    units = []
    inputs = {}
    consumed = []

    def add(name, data):
        if not re.fullmatch(r"[\w/]+\.lean", name):
            raise ValueError("Invalid Lean module")
        dest = root / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        units.append(name)
        inputs[name] = digest(data)

    if "historical_replay" in c:
        a = next(a for a in c["artifacts"] if a["purpose"] == "replay_input")
        data = (assets / a["sha256"]).read_bytes()
        verify_artifact(a, data)
        if digest(data) != c["historical_replay"]["input_sha256"]:
            raise ValueError("Replay digest changed")
        add("Replay.lean", data)
        consumed = [a["sha256"] for a in c["artifacts"]]
        theorem = "solution"
    else:
        snap = c["provenance"]["snapshot"]
        db = sqlite3.connect(
            f"file:{Path(args.imports).resolve() / (snap + '.sqlite')}?mode=ro",
            uri=True,
        )
        tag = env["mathlib"][:7]
        selected = json.loads(Path(args.select).read_bytes()) if args.select else {}
        selected[c["formal"]["theorem_id"]] = c["submission"]["id"]
        seen = set()
        active = set()

        def compile_target(row):
            module = row["module"]
            if module in seen:
                return
            if module in active:
                raise ValueError("Dependency cycle")
            active.add(module)
            statement = take(RAW + "/" + snap + "/" + row["statement_path"])
            if row["url"].encode() not in statement.split(b"\n\n", 1)[0]:
                raise ValueError("Changed target file")
            body = statement.decode()
            solution = None
            if module.startswith("Theorems."):
                candidates = [s for s in row["solutions"] if s["proof_type"] == "prove"]
                if row["id"] in selected:
                    candidates = [
                        s for s in candidates if s["id"] == selected[row["id"]]
                    ]
                if len(candidates) != 1:
                    raise ValueError(
                        "Missing dependency or ambiguous selected proof: " + row["id"]
                    )
                sol = candidates[0]
                raw = take(RAW + "/" + snap + "/" + sol["path"])
                header, _, source = raw.partition(b"\n\n")
                if sol["url"].encode() not in header or digest(source) != sol.get("exported_sha256", sol["sha256"]):
                    raise ValueError("Changed submission")
                if (
                    row["id"] == c["formal"]["theorem_id"]
                    and sol["sha256"] != c["submission"]["solution_sha256"]
                ):
                    raise ValueError("Changed selected proof")
                solution = source.decode()
                consumed.append(
                    {
                        "theorem_id": row["id"],
                        "submission_id": sol["id"],
                        "proof_sha256": digest(source),
                        "export_file_sha256": digest(raw),
                        "target_sha256": digest(statement),
                    }
                )
            for dep in dict.fromkeys(imports(body) + imports(solution or "")):
                if dep == "Mathlib" or dep.startswith("Mathlib."):
                    continue
                if not MODULE.fullmatch(dep):
                    raise ValueError("Unsupported import: " + dep)
                # A name is not an identity. Resolve the exact exported module within this environment.
                hit = db.execute(
                    "SELECT body FROM items WHERE env=? AND name=?",
                    (tag, dep.split("_", 1)[1]),
                ).fetchone()
                if not hit:
                    hit = db.execute(
                        "SELECT body FROM items WHERE env=? AND replace(name,'.','_')=? LIMIT 2",
                        (tag, dep.split("_", 1)[1]),
                    ).fetchall()
                    if len(hit) != 1:
                        raise ValueError("Unresolved module: " + dep)
                    hit = hit[0]
                child = json.loads(zlib.decompress(hit[0]))
                if child["module"] != dep:
                    raise ValueError("Ambiguous module: " + dep)
                compile_target(child)
            if solution:
                ns = "AtlasProof" + sol["id"].replace("-", "")
                imp = "\n".join("import " + d for d in dict.fromkeys(imports(solution)))
                stripped = "\n".join(
                    line
                    for line in solution.splitlines()
                    if not line.strip().startswith("import ")
                )
                add(
                    ns + ".lean",
                    (
                        imp
                        + "\nnamespace "
                        + ns
                        + "\n"
                        + stripped
                        + "\nend "
                        + ns
                        + "\n"
                    ).encode(),
                )
                actual = row["theorem_name"]
                if not re.fullmatch(r"[\w.']+", actual):
                    raise ValueError("Unsupported Lean identifier")
                name = actual.rsplit(".", 1)[-1]
                patched, n = re.subn(
                    r"(?m)^(\s*(?:protected\s+)?theorem\s+)(?:(?:"
                    + re.escape(actual)
                    + ")|(?:"
                    + re.escape(name)
                    + r"))(?=\s|[({:])",
                    lambda m: m[0] + "AtlasExpected",
                    body,
                )
                if n != 1:
                    raise ValueError("Target declaration could not be isolated")
                proof = ns + ".solution"
                body = (
                    f"import {ns}\n"
                    + patched
                    + f"""
open Lean Elab Command in
run_cmd do
  let e ← getEnv
  let some target := e.find? `{actual}AtlasExpected | throwError "missing expected type"
  let some proof := e.find? `{proof} | throwError "missing selected proof"
  let levels := target.levelParams.map Lean.Level.param
  let renamed := proof.type.instantiateLevelParams proof.levelParams levels
  unless target.levelParams.length == proof.levelParams.length && target.type == renamed do
    throwError "selected proof type differs from target"
  liftCoreM <| addDecl (.thmDecl {{name := `{actual}, levelParams := target.levelParams, type := target.type, value := mkConst `{proof} levels}})
#print axioms {actual}
"""
                )
            add(module.replace(".", "/") + ".lean", body.encode())
            active.remove(module)
            seen.add(module)

        hit = db.execute(
            "SELECT body FROM items WHERE env=? AND uid=?",
            (tag, c["formal"]["theorem_id"]),
        ).fetchone()
        if not hit:
            raise ValueError("Target missing from pinned import")
        compile_target(json.loads(zlib.decompress(hit[0])))
        db.close()
        theorem = c["formal"]["theorem_name"]
    plan = dict(
        evidence=pin(record),
        theorem_id=c["formal"]["theorem_id"],
        submission_id=c["submission"]["id"],
        solution_sha256=c["submission"]["solution_sha256"],
        formal_target=c["formal"]["theorem_name"],
        theorem=theorem,
        exact_target_type=c["formal"]["statement_url"],
        environment=env,
        units=units,
        inputs=inputs,
        consumed=consumed,
    )
    (root / "plan.json").write_bytes(canonical(plan))
    if args.profile:
        return check_plan(root, Path(args.profile))
    return {"state": "prepared", "plan_sha256": digest(canonical(plan)), "units": units}
