"""Repeat a check of the record from a copy of the public archive, with no account anywhere.

    python -m atlas rerun list|calculation|proof|proofs|quotations [WHICH] --copy FOLDER

FOLDER is what `scripts/verify_archive.py` writes: `public.sqlite` and `objects/`. A program or a proof runs in a container that
has no network. Docker builds the container from the recipes in `scripts/` the first time, from public sources only.
Quotations are looked up in the paper's LaTeX, which comes from arXiv.

Exit 0: the check comes out as the record says. 1: it does not. 2: the copy does not hold what was asked for. 3: this computer
could not finish it, which says nothing about the record.
"""

import gzip
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import Request, urlopen

from . import archive, collections

ROOT = Path(__file__).resolve().parents[1]
UNREPEATED = "invalid replay evidence"
# On another processor the last digits of a number can differ.
NEAR = 1e-6
NUMBER = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")


def script(path):
    spec = importlib.util.spec_from_file_location("atlas_" + Path(path).stem, ROOT / "scripts" / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def image(folder, recipe="Dockerfile", **options):
    """The container of one of the recipes. It is built when Docker does not hold it for exactly these files."""
    place = ROOT / "scripts" / folder
    content = json.dumps([{p.name: archive.digest(p.read_bytes()) for p in sorted(place.iterdir()) if p.is_file()}, recipe, options], sort_keys=True)
    name = f"atlas-{folder}:{archive.digest(content.encode())[:16]}"
    if subprocess.run(["docker", "image", "inspect", name], capture_output=True).returncode:
        print(f"Building {name} from scripts/{folder}/{recipe}. The first time this takes a while.", file=sys.stderr)
        subprocess.run(["docker", "build", "--tag", name, "--file", str(place / recipe), *(f"--build-arg={k}={v}" for k, v in options.items()), str(place)],
                       check=True, stdout=2)
    return name


class Copy:
    def __init__(self, folder):
        self.files = archive.Local(Path(folder) / "objects")
        self.db = sqlite3.connect(f"file:{Path(folder).resolve() / 'public.sqlite'}?mode=ro", uri=True)

    def file(self, sha256):
        data = self.files.get(archive.objectkey(sha256))
        if archive.digest(data) != sha256:
            raise ValueError("A file of the copy has changed: " + sha256)
        return data

    def collection(self, identifier):
        data = self.files.get(collections.PREFIX + identifier + ".gz")
        if archive.digest(data) != identifier:
            raise ValueError("An object of the copy has changed: " + identifier)
        return json.loads(gzip.decompress(data))

    def accepted(self):
        """Every accepted result with the decision about it, newest first."""
        for (body,) in self.db.execute("SELECT r.body FROM heads h JOIN revisions r ON r.id=h.id AND r.revision=h.revision WHERE r.kind='review_decision' ORDER BY r.seq DESC"):
            decision = json.loads(body)["content"]
            target = decision["target"]
            row = self.db.execute("SELECT r.body FROM revisions r JOIN heads h ON h.id=r.id AND h.revision=r.revision WHERE r.id=? AND r.revision=?", (target["id"], target["revision"])).fetchone()
            if row:
                yield target["id"], json.loads(row[0])["content"], decision


# ---- Calculations ----

def calculations(copy):
    for key, result, decision in copy.accepted():
        if (decision.get("referee_round") or {}).get("calculation_replay"):
            yield key, result, decision


def compared(before, after):
    """How two outputs differ: the text between the numbers, and the largest relative difference of a number. And whether they agree."""
    if NUMBER.sub("#", before) != NUMBER.sub("#", after):
        return "different text", False
    pairs = [(float(a), float(b)) for a, b in zip(NUMBER.findall(before), NUMBER.findall(after)) if a != b]
    most = max(abs(a - b) / max(abs(a), abs(b), 1e-300) for a, b in pairs)
    return f"same text, {len(pairs)} numbers differ, the most by a factor of 1 + {most:.1e}", most <= NEAR


def calculation(copy, which=None):
    found = next(((k, r, d) for k, r, d in calculations(copy) if which in (None, k)), None)
    if not found:
        raise ValueError("The copy holds no accepted calculation " + (which or ""))
    key, result, decision = found
    runner = script("calculation/run.py")
    runner.IMAGE = image("calculation")
    checks = decision["referee_round"]["calculation_replay"]["checks"]
    printed = {a["sha256"] for a in decision["artifacts"]}
    programs = []
    with tempfile.TemporaryDirectory() as folder:
        paths = []
        for check in checks:
            paths.append(Path(folder) / (check["file"] + ".py"))
            paths[-1].write_bytes(copy.file(check["file"]))
        for check, row in zip(checks, runner.run(paths)):
            same = False
            if row.get("exit") in ("timeout", 137):
                outcome, same = f"no answer: the program did not end on this computer ({row['exit']})", None
            elif row.get("exit") != 0:
                outcome = "failed: " + str(row.get("detail") or row.get("stderr"))[-600:]
            elif row["stdout_sha256"] == check["stdout_sha256"]:
                outcome, same = "identical, byte for byte", True
            elif check["stdout_sha256"] in printed and "output" in row:
                outcome, same = compared(copy.file(check["stdout_sha256"]).decode(), row["output"])
            else:
                outcome = "different, and the record holds only the fingerprint of what Atlas got"
            programs.append(dict(program=check["file"], bytes_printed=row.get("stdout_bytes"), outcome=outcome, agrees=same))
    return dict(result=key, title=result["title"], programs=programs)


# ---- Proofs ----

ACCEPTED = "accepted by Lean and Nanoda"


def desk_proofs(copy):
    """Accepted proofs of steps whose Lean statement was fixed on the desk."""
    for key, result, decision in copy.accepted():
        fixed = ((result.get("milestone") or {}).get("pack") or {}).get("body", {}).get("fixed_theorem")
        if fixed and (decision.get("referee_round") or {}).get("kernel_replay"):
            yield key, result, fixed


def desk_proof(copy, key, result, fixed):
    proof = next(a["sha256"] for a in result["artifacts"] if a["purpose"] == "proof")
    profile = fixed.get("profile", "standard")
    lean = image("lean-replay")
    if profile == "mathlib":
        lean = image("lean-replay", "Dockerfile.mathlib", LEAN=lean)
    exact = subprocess.run(["docker", "image", "inspect", "--format", "{{.Id}}", lean], check=True, capture_output=True, text=True).stdout.strip()
    with tempfile.TemporaryDirectory() as folder:
        challenge, solution = Path(folder) / "Challenge.lean", Path(folder) / "Solution.lean"
        challenge.write_text(fixed["source"])
        solution.write_bytes(copy.file(proof))
        done = subprocess.run(["bash", str(ROOT / "scripts/lean-replay/check.sh"), exact, fixed["theorem"], str(challenge), str(solution)],
                              cwd=folder, capture_output=True, text=True, env={**os.environ, "ATLAS_LEAN_PROFILE": profile})
    if done.returncode:
        return dict(result=key, title=result["title"], outcome=refusal(done))
    return dict(result=key, title=result["title"], outcome=ACCEPTED, receipt=json.loads(done.stdout))


def papers(copy, paper=None):
    """Each paper of the copy with its records."""
    head = json.loads(copy.files.get(collections.HEAD))
    for group in copy.collection(head["snapshot"])["groups"]:
        if paper in (None, "", group["slug"]):
            yield group, {row["key"]: row for _, part, _ in group["parts"] for row in copy.collection(part)}


def stands(row):
    """A recorded proof that nobody has withdrawn. One whose earlier check cannot be repeated is given to the checkers too."""
    return row["kind"] == "proof" and bool(row["fields"].get("replay_bundle")) and row["fields"].get("withdrawal", UNREPEATED).startswith(UNREPEATED)


def recorded_proofs(copy, paper=None):
    """Proofs that are recorded with the papers, as (paper, rows, result)."""
    for group, rows in papers(copy, paper):
        for row in rows.values():
            if stands(row):
                yield group["slug"], rows, row


def shared(copy, name, memo={}):
    """The records of the paper that holds a definition used by the proofs of another paper."""
    if copy not in memo:
        memo[copy] = {row["key"].removeprefix("lean/"): group["slug"] for group, rows in papers(copy) for row in rows.values() if row["key"].startswith("lean/Def_")}
    if name not in memo[copy]:
        raise ValueError("The record does not publish " + name)
    return next(papers(copy, memo[copy][name]))[1]


def job(copy, rows, row):
    """What the checkers need: the fixed statement, the submitted file, and every definition and earlier proof they import."""
    judge = script("paper-proofs/judge.py")

    def text(key, rows=rows):
        if key not in rows and key.startswith("lean/Def_"):
            rows = shared(copy, key.removeprefix("lean/"))
        held = rows.get(key, {}).get("file") or {}
        if "object" not in held and "text" not in held:
            raise ValueError("The record does not publish " + key)
        found = held["text"] if "text" in held else copy.collection(held["object"])[key]
        if archive.digest(found.encode()) != held["sha256"]:
            raise ValueError("A file of the copy has changed: " + key)
        return found

    def bundle(result):
        folder = result["fields"]["replay_bundle"]
        receipt = rows[folder + "/receipt.json"]["fields"]
        if receipt["theorem"] != result["fields"]["theorem"]:
            raise ValueError("The receipt is about another theorem")
        return receipt, text(folder + "/Solution.lean")

    proved = {"Theorems.Thm_" + r["fields"]["theorem"].replace(".", "_"): r for r in rows.values()
              if stands(r) and r["fields"].get("theorem")}
    modules = {}

    def add(names):
        for name in sorted(names):
            if name in modules or name.split(".")[0] == "Mathlib":
                continue
            if name in proved:
                receipt, solution = bundle(proved[name])
                needs = judge.imports_of(solution + "\n" + receipt["preamble"])
                add(needs)
                modules[name] = judge.premise(proved[name]["key"].split("/")[1], receipt["theorem"], needs, judge.renamed(solution, receipt["theorem"]))
            elif re.fullmatch(r"Definitions\.Def_\w+", name):
                source = text("lean/" + name.split(".")[1] + ".lean")
                add(judge.imports_of(source))
                modules[name] = source
            else:
                raise ValueError("The record does not hold what this proof imports: " + name)

    receipt, submitted = bundle(row)
    add(judge.imports_of(receipt["preamble"]) | judge.imports_of(submitted))
    return {**{k: receipt[k] for k in ("theorem", "preamble", "statement")}, "submitted": submitted, "modules": modules}


class Stopped(Exception):
    pass


def refusal(done):
    """Status 21 says that Lean can't read the proof, and 22 that a checker refuses it. Any other says that the machine could not finish, and nothing about the proof."""
    said = done.stderr if isinstance(done.stderr, str) else done.stderr.decode(errors="replace")
    return ("refused: " if done.returncode in (21, 22) else f"no answer (status {done.returncode}): ") + said[-1500:]


def second(rows, row):
    """What two checkers found of a recorded proof before, where the record says it."""
    return rows.get(row["fields"]["replay_bundle"] + "/checkers.json", {}).get("fields", {})


def recorded_proof(copy, paper, rows, row):
    lean = image("paper-proofs")
    name = paper + "/" + row["key"].split("/")[1]
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        (folder / "job.json").write_text(json.dumps(job(copy, rows, row)))

        def step(which, out, *held):
            """One step of the judge, alone in a container. It can read the job and what earlier steps finished, and it can write only its own answer."""
            scratch = folder / ("scratch-" + which)
            scratch.mkdir()
            scratch.chmod(0o1777)
            files = [folder / "job.json", *held]
            with open(folder / out, "wb") as answer:
                done = subprocess.run(["docker", "run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--memory", "12g",
                                       *(part for f in files for part in ("--volume", f"{f}:/{f.name}:ro")), "--volume", f"{scratch}:/tmp", lean, which, *("/" + f.name for f in files)],
                                      stdout=answer, stderr=subprocess.PIPE)
            # What the container wrote belongs to its own user.
            subprocess.run(["docker", "run", "--rm", "--network", "none", "--user", "0:0", "--volume", f"{scratch}:/tmp", "--entrypoint", "sh", lean, "-c", "rm -rf /tmp/* /tmp/.[!.]*"],
                           capture_output=True)
            if done.returncode:
                raise Stopped(done)
            (folder / out).chmod(0o444)
            return folder / out

        try:
            exports = step("statement", "statement.ndjson"), step("proof", "proof.ndjson")
            report = json.loads(step("judge", "report.json", *exports).read_text())
        except Stopped as stop:
            return dict(result=name, theorem=row["fields"]["theorem"], outcome=refusal(*stop.args))
    earlier, outcome = second(rows, row), ACCEPTED
    if earlier and earlier["statement_export_sha256"] != report["challenge_export_sha256"]:
        outcome = "refused: the statement that both checkers read is not the one that they read when the proof was recorded"
    return dict(result=name, theorem=report["theorem"], outcome=outcome, report=report)


def proof(copy, which=None):
    if which is None or which.startswith("urn:"):
        for key, result, fixed in desk_proofs(copy):
            if which in (None, key):
                return desk_proof(copy, key, result, fixed)
    if which and which.startswith("urn:"):
        raise ValueError("The copy holds no accepted proof " + which)
    paper, _, number = (which or "").partition("/")
    held = [(p, rows, r) for p, rows, r in recorded_proofs(copy, paper) if not number or r["key"] == "results/" + number]
    if not held:
        raise ValueError("The copy holds no recorded proof " + (which or ""))
    size = lambda found: (found[1].get(found[2]["fields"]["replay_bundle"] + "/Solution.lean", {}).get("file") or {}).get("bytes", 1 << 30)
    return recorded_proof(copy, *min(held, key=size))


def proofs(copy, part="1/1", waiting=False):
    """Every proof recorded with a paper, or one part of them, or those that only one checker has accepted so far."""
    place, parts = (int(n) for n in part.split("/"))
    if not 1 <= place <= parts:
        raise ValueError("Give a part such as 2/20")
    number = 0
    for paper, rows, row in recorded_proofs(copy):
        if waiting and second(rows, row):
            continue
        number += 1
        if number % parts == place % parts:
            try:
                yield recorded_proof(copy, paper, rows, row)
            except ValueError as err:
                yield dict(result=paper + "/" + row["key"].split("/")[1], theorem=row["fields"]["theorem"], outcome=f"refused: {err}")


# ---- Quotations ----

def latex(version, given=None):
    """The files of a paper as arXiv sends them, or from the same download kept in a file."""
    if given:
        packed = Path(given).read_bytes()
    else:
        with urlopen(Request("https://arxiv.org/src/" + version, headers={"User-Agent": "Atlas quotation check"}), timeout=90) as answer:
            packed = answer.read()
    raw = gzip.decompress(packed) if packed.startswith(b"\x1f\x8b") else packed
    if raw.startswith(b"%PDF"):
        raise ValueError("arXiv holds this paper only as a PDF. Its quotations were taken from the text of the PDF")
    try:
        with tarfile.open(fileobj=io.BytesIO(raw)) as packet:
            return {m.name.removeprefix("./"): packet.extractfile(m).read() for m in packet if m.isreg()}
    except tarfile.ReadError:
        return {"": raw}


def quotations(copy, paper, given=None):
    """Look for every quotation of a paper in the paper's own LaTeX, by its length and SHA-256. Only the amount of white space is set aside."""
    found = next(papers(copy, paper), None) if paper else None
    if not found:
        raise ValueError("Name a paper of the copy by its arXiv number")
    group, rows = found
    if "paper_version" not in group:
        raise ValueError("arXiv does not hold this paper. Its page in the record links to the publisher's copy")
    if not any(row.get("quoted") for row in rows.values()):
        raise ValueError("The copy holds the fingerprint of no quotation of this paper, so there is nothing to look for")
    files = {name: " ".join(data.decode("utf-8", "replace").split()).encode() for name, data in latex(group["paper_version"], given).items()}
    wanted, elsewhere = {}, []
    for row in rows.values():
        for q in row.get("quoted", []):
            name = "" if "" in files else q["file"].removeprefix("tex/")
            if name in files:
                wanted.setdefault((name, q["bytes"]), {}).setdefault(q["sha256"], []).append(row["key"])
            else:
                elsewhere.append(dict(record=row["key"], file=q["file"]))
    places = {}
    for (name, size), sought in wanted.items():
        text, last = memoryview(files[name]), len(files[name]) - size
        # Most quotations begin a word. The others are looked for at every place.
        for starts in (lambda: (i for i in range(last + 1) if i == 0 or text[i - 1] == 32), lambda: range(last + 1)):
            left = {h for h in sought if (name, h) not in places}
            for i in starts() if left else ():
                h = hashlib.sha256(text[i:i + size]).hexdigest()
                if h in left:
                    places[name, h] = i
                    left.discard(h)
                    if not left:
                        break
    absent = [dict(record=key, file=name) for (name, _), sought in wanted.items() for h, keys in sought.items() if (name, h) not in places for key in keys]
    return dict(paper=group["paper_version"], quotations_in_the_paper=sum(len(keys) for (name, _), sought in wanted.items() for h, keys in sought.items() if (name, h) in places),
                not_in_the_paper=absent, from_another_file=elsewhere)


def listed(copy):
    return dict(calculations=[dict(result=k, title=r["title"]) for k, r, _ in calculations(copy)],
                proofs=[dict(result=k, title=r["title"]) for k, r, _ in desk_proofs(copy)] +
                       [dict(result=p + "/" + r["key"].split("/")[1], theorem=r["fields"]["theorem"], checkers=2 if second(rows, r) else 1) for p, rows, r in recorded_proofs(copy)])


def status(found):
    """What a result says about the record, as the number that the command ends with."""
    if "programs" in found:
        ends = [p["agrees"] for p in found["programs"]]
        return 1 if False in ends else 3 if None in ends else 0
    if "outcome" in found:
        return 0 if found["outcome"] == ACCEPTED else 1 if found["outcome"].startswith("refused") else 3
    if "not_in_the_paper" in found:
        return int(bool(found["not_in_the_paper"]) or not found["quotations_in_the_paper"])
    return 0


def main(args):
    try:
        copy = Copy(args.copy)
        if args.what == "proofs":
            # One line for each, as soon as it is done. The run can take a day on one computer.
            ends = []
            for found in proofs(copy, args.part, args.waiting):
                ends.append(status(found))
                print(json.dumps(found, ensure_ascii=False), flush=True)
            print(f"{ends.count(0)} accepted by both checkers, {ends.count(1)} refused, {ends.count(3)} without an answer", file=sys.stderr)
            return 1 if 1 in ends else max(ends, default=0)
        found = listed(copy) if args.what == "list" else quotations(copy, args.which, args.source) if args.what == "quotations" else \
            (calculation if args.what == "calculation" else proof)(copy, args.which)
    except ValueError as err:
        print(err, file=sys.stderr)
        return 2
    print(json.dumps(found, indent=2, ensure_ascii=False))
    return status(found)
