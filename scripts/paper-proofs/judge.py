"""Give one proof that is recorded with a paper to two proof checkers.

    judge.py JOB.json   -> the report on standard output

JOB.json holds the recorded statement (`theorem`, `preamble`, `statement`), the file that proves it (`submitted`) and the
text of every module that the two import apart from Mathlib (`modules`).

The Lean in which the proof was written exports the statement and the submitted file under one name. The comparator of a
later Lean reads the two exports. It compares the statements and everything they are defined by, and then Lean and Nanoda, a
checker written separately, each check every step of the proof and every library theorem below it. No submitted code runs
while the exports are judged.

Exit 0: both accept. 22: they refuse, or a file can't be read; the reason is on standard error. Any other exit: no answer.
The Dockerfile beside this file sets the four paths below. The research repository holds the same bytes as aether/judge.py.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

SCHEMA = "aether.proof-checkers/1"
# The comparator expects these in every export, whether or not the proof needs them.
BUILTINS = """propext Quot.sound Classical.choice Quot Quot.mk Quot.lift Quot.ind Nat.add Nat.sub Nat.mul Nat.pow Nat.gcd Nat.div
Nat.mod Nat.beq Nat.ble Nat.land Nat.lor Nat.xor Nat.shiftLeft Nat.shiftRight String.ofList Char.ofNat List eagerReduce Nat
String String.mk Char optParam autoParam semiOutParam outParam""".split()
AXIOMS = ["propext", "Quot.sound", "Classical.choice"]
IMPORT = re.compile(r"^import .+$", re.M)


class Refused(ValueError):
    pass


class Stopped(RuntimeError):
    """A process was killed, for want of memory or because the machine was needed. It says nothing about the proof."""


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def modules_digest(job):
    """The definitions and earlier proofs that a statement and its proof are built on."""
    return sha(json.dumps(job["modules"], sort_keys=True, separators=(",", ":")))


def imports_of(text):
    return set(re.findall(r"^import\s+(\S+)\s*$", text, re.M))


def renamed(solution, theorem):
    """A submission names its theorem `solution`. A later proof imports it under the name of the theorem that it proves."""
    source, n = re.subn(r"^[ \t]*theorem solution\b", "theorem _root_." + theorem, solution, flags=re.M)
    if n != 1:
        raise ValueError("unsupported premise declaration: " + theorem)
    return "section\n" + IMPORT.sub("", source) + "\nend"


def premise(identifier, theorem, needs, source):
    """The module of an earlier recorded proof. Its own names stay apart from those of the proof that imports it."""
    opened = len(re.findall(r"^(?:(?:noncomputable|public) +)*(?:namespace|section)\b", source, re.M))
    closed = len(re.findall(r"^end(?:[ \t]|$)", source, re.M))
    scope = "AetherPremise_" + identifier
    return "\n".join([*("import " + n for n in sorted(needs)), f"namespace {scope}", "open _root_." + theorem.rsplit(".", 1)[0], source,
                      *["end"] * max(0, opened - closed), "end " + scope]) + "\n"


def sides(job):
    """The recorded statement and the submitted proof of it, as two files that declare the same name."""
    preamble = imports_of(job["preamble"])
    namespace, name = job["theorem"].rsplit(".", 1)
    target, found = re.subn(r"\btheorem " + re.escape(name) + r"(?![\w'!?₀-₉])", "theorem aetherExpected", job["statement"], count=1)
    if not found:
        raise ValueError("unsupported target declaration")

    def side(extra, value):
        return "\n".join([*("import " + n for n in sorted(preamble | extra) or ["Mathlib"]), IMPORT.sub("", job["preamble"]), target, f"""
open Lean Elab Command Meta in
run_cmd do
  let some t := (← getEnv).find? `{namespace}.aetherExpected | throwError "the recorded statement is missing"
  let value ← liftTermElabM ({value})
  liftCoreM <| addDecl <| .thmDecl {{ name := `aetherRecorded, levelParams := t.levelParams, type := t.type, value }}
"""])
    return side(set(), "mkSorry t.type true"), side({"Submitted"}, "pure (mkConst `solution (t.levelParams.map .param))")


def run(argv, log, *, cwd, env, limit, out=None):
    with open(log, "ab") as errors:
        done = subprocess.run(argv, cwd=cwd, env=env, stdout=out or errors, stderr=errors, timeout=limit)
    if done.returncode < 0 or done.returncode in (137, 143):
        raise Stopped(f"{Path(argv[0]).name} was killed (status {done.returncode})")
    if done.returncode:
        raise Refused(Path(log).read_text(errors="replace")[-3000:])


def judged(job, tools, stage):
    """tools: `lean` is the bin folder of the Lean that the proof was written in, `path` its LEAN_PATH with Mathlib, `export` a
    lean4export built with it, and `judge` the bin folder of the Lean that has the comparator and Nanoda."""
    challenge, solution = sides(job)
    log = stage / "log"
    env = {**os.environ, "PATH": tools["lean"] + ":" + os.environ["PATH"]}
    shared = stage / "shared"
    # A module stands after everything that it imports.
    for name, text in job["modules"].items():
        path = shared / (name.replace(".", "/") + ".lean")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        run(["lean", "-o", path.with_suffix(".olean"), path], log, cwd=shared, env={**env, "LEAN_PATH": f"{shared}:{tools['path']}"}, limit=1800)
    exports = {}
    for name, files in {"challenge": {"Proof": challenge}, "solution": {"Submitted": job["submitted"], "Proof": solution}}.items():
        folder = stage / name
        folder.mkdir()
        here = {**env, "LEAN_PATH": f"{folder}:{shared}:{tools['path']}"}
        for module, text in files.items():
            (folder / (module + ".lean")).write_text(text)
            run(["lean", "-o", module + ".olean", module + ".lean"], log, cwd=folder, env=here, limit=3600)
        exports[name] = stage / (name + ".ndjson")
        with open(exports[name], "wb") as out:
            run([tools["export"], "Proof", "--", "aetherRecorded", *BUILTINS], log, cwd=folder, env=here, limit=1800, out=out)
    config = stage / "config.json"
    config.write_text(json.dumps(dict(challenge_module="Challenge", solution_module="Solution", theorem_names=["aetherRecorded"], definition_names=[],
        permitted_axioms=AXIOMS, external_kernels={"nanoda": [tools["judge"] + "/nanoda_bin"]})))
    court = {**os.environ, "PATH": tools["judge"] + ":" + os.environ["PATH"], "HOME": str(stage)}
    (stage / "lakefile.toml").write_text('name = "aether_checkers"\n')
    run(["lake", "update"], log, cwd=stage, env=court, limit=300)
    run(["lake", "comparator", "--inadvisably-no-sandbox", f"--config={config}", f"--challenge-from-export={exports['challenge']}",
         f"--solution-from-export={exports['solution']}"], log, cwd=stage, env=court, limit=7200)
    text = log.read_text(errors="replace")
    if "nanoda kernel accepts the solution" not in text or "Lean default kernel accepts the solution" not in text:
        raise Refused(text[-3000:])
    digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
    return dict(schema=SCHEMA, theorem=job["theorem"], solution_sha256=sha(job["submitted"]), modules_sha256=modules_digest(job), kernels=["Lean", "Nanoda"], judge=version(tools, stage),
        challenge_sha256=sha(challenge), challenge_export_sha256=digest(exports["challenge"]), solution_export_sha256=digest(exports["solution"]),
        checked_at=time.strftime("%Y-%m-%d", time.gmtime()))


def version(tools, home):
    return subprocess.check_output([tools["judge"] + "/lean", "--version"], text=True, env={"PATH": tools["judge"], "HOME": str(home)}).strip()


if __name__ == "__main__":
    tools = {k: os.environ["ATLAS_" + k.upper()] for k in ("lean", "path", "export", "judge")}
    with tempfile.TemporaryDirectory() as folder:
        try:
            print(json.dumps(judged(json.loads(Path(sys.argv[1]).read_text()), tools, Path(folder)), indent=1))
        except (Refused, ValueError, subprocess.TimeoutExpired) as err:
            sys.stderr.write(str(err) + "\n")
            sys.exit(22)
