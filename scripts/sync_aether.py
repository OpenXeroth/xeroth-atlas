"""Publish the scientific collections identified by Aether's project records guide."""

from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.request import Request, urlopen

import accepted_work
import claim_record
import connections
import earlier_states
import gaps
import instructions
import open_work
import plain_tex

ARCHIVE = "640d11edf4d9dd01c37ab347ce3a577c836dd107"
RESEARCH_HANDOFF = "e83d5537bf72a593396dd46d523b7a4607e1a68a"
# Source quotations, paper sources and datasets stay at source.
FIELDS = set(
    """statement applies location paper premises regime supersedes reason claim type theorem proposal
title correspondence note source definition quantity units depends_on range compiled replay_digest receipt_digest
reasoning review source_check comparison_record interpretation observed comparison_rule comparison operator
comparison_basis independence_evidence artifact_digest uncertainty claim_dataset claim_value interval_type measured
measured_source measured_dataset lineage source_digest reported_value qualification outcome study finding computed
related_source observable version_note historical_evidence method reading contrast assessment diagnostic controls
precision validation observation version scope_review sources source_span printed_form test mission origin result
implementation replay_bundle artifact expect support_digests withdrawal why rests_on_unrecorded answer""".split()
)
SENSITIVE = re.compile(
    r"\b(?:weapon(?:ization|isation|s)?|warhead|missiles?|munition|pathogen|virulence|bioweapon|malware|exploit chain|remote code execution|synthesis screening)\b",
    re.I,
)


# Words with an ordinary meaning in physics or statistics are left out: ballistic light, an attack on a test.
RESTRICTED_TOPIC = re.compile(
    r"\b(?:firearm|explosive|munitions?|pathogens?|virus|viruses|viral|bacteria|bacterial|biological agent|missiles?|malware|shellcode|synthesis screening|radiological dispersal)\b",
    re.I,
)
# A paper's own source, a dataset or another project's file is recorded by place and digest only.
SOURCE_FOLDERS = {"tex", "sources", "upstream", "papers", "pdf", "inputs"}
PUBLISHED_FILES = {".py", ".lean", ".check", ".out", ".log"}
FILE_LIMIT = 1_000_000
# Programs and logs name folders of the machine that ran them. The published copy keeps the path inside the
# repository, and the record gives the digest of the file as it ran. A proof is published byte for byte.
MACHINE_FOLDER = re.compile(
    r"/mnt/data/work/(?:(?:aether|atlas|[\w-]+/harness)/(?=aether))?"
)


def withheld(path, text=None, subject=""):
    """Why a file's text is not published, or None when it is."""
    p = Path(path)
    if SOURCE_FOLDERS.intersection(p.parts[3:-1]) or p.suffix in (
        ".tex",
        ".csv",
        ".tsv",
        ".pdf",
    ):
        return "It comes from the paper's own source or from a dataset. Atlas records where it is and its digest."
    if p.suffix not in PUBLISHED_FILES:
        return "It is a working file. Atlas records where it is and its digest."
    if text is None:
        return None
    if not text.strip():
        return "The file is empty."
    if "\ufffd" in text or len(text.encode()) > FILE_LIMIT:
        return "It is not a text file that Atlas can show."
    if SENSITIVE.search(subject + " " + text) or RESTRICTED_TOPIC.search(
        subject + " " + text
    ):
        return "It mentions a subject that Atlas keeps private."
    return None


def quotes_paper(text):
    return clean(text) != text.strip() or bool(
        re.search(r'https?://[^\s]*@|--- quote|BEGIN .*KEY|[“"][^”"\n]{160}', text)
    )


def digest(b):
    return hashlib.sha256(b).hexdigest()


def second_check(report, receipt, solution):
    """What two separate checkers found of a recorded proof, once their report is shown to be about that proof."""
    if report.get("schema") != "aether.proof-checkers/2" or report.get("kernels") != ["Lean", "Nanoda"]:
        raise ValueError("Unknown report of proof checkers")
    if not all(re.fullmatch(r"[a-f0-9]{64}", str(report.get(k))) for k in ("challenge_export_sha256", "solution_export_sha256")):
        raise ValueError("The report does not say what the proof checkers read")
    if not (
        report["theorem"] == receipt["theorem"]
        and report["solution_sha256"] == receipt["solution_sha256"] == digest(solution.encode())
    ):
        raise ValueError("The proof checkers read another proof")
    return dict(
        theorem=report["theorem"],
        kernels=" and ".join(report["kernels"]),
        judge=report["judge"],
        checked_at=report["checked_at"],
        solution_sha256=report["solution_sha256"],
        statement_export_sha256=report["challenge_export_sha256"],
        proof_export_sha256=report["solution_export_sha256"],
    )


def encode(obj):
    return json.dumps(
        obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode()


def paths(root, revision, roots):
    data = subprocess.check_output(
        ["git", "-C", str(root), "ls-tree", "-rz", revision, "--", *roots]
    )
    found = {}
    for line in data.split(b"\0"):
        if line:
            meta, name = line.split(b"\t", 1)
            mode, kind, oid = meta.split()
            if kind == b"blob" and mode != b"120000":
                found[name.decode()] = oid.decode()
    return found


def heading(text, fallback):
    return next(
        (l.strip("# *\t")[:200] for l in text.splitlines() if l.startswith("# ")),
        fallback,
    )


def words(s):
    return set(re.findall(r"[a-z0-9]{2,40}", s.lower()))


def clean(text):
    text = re.sub(r"(?ms)^\s*\x60\x60\x60[^\n]*\n.*?^\s*\x60\x60\x60[^\n]*", "", text)
    text = re.sub(r"(?m)^>.*$", "", text)
    text = re.sub(
        r"(?m)^(?:\s*[-+\d.eE]+[,\t]){2,}\s*[-+\d.eE]+\s*$",
        "[Numerical data retained at source.]",
        text,
    )
    text = re.sub(
        r"\[\s*(?:[-+\d.eE]+\s*,\s*){8,}[-+\d.eE]+\s*\]",
        "[Numerical data retained at source.]",
        text,
    )
    return "\n".join(
        l
        for l in text.splitlines()
        if not re.search(
            r"/Users/|/home/|/mnt/data/|Bearer |BEGIN .*PRIVATE KEY|(?:token|password|secret|api_key)\s*[:=]",
            l,
            re.I,
        )
    ).strip()


def exporter():
    """What produced a projection. A change to any of these files rebuilds an unchanged source revision."""
    return digest(b"".join(Path(m).read_bytes() for m in (__file__, claim_record.__file__, plain_tex.__file__, connections.__file__, accepted_work.__file__, gaps.__file__, instructions.__file__, open_work.__file__, earlier_states.__file__)))


def arxiv(path):
    with urlopen(
        Request(
            "https://export.arxiv.org/" + path,
            headers={"User-Agent": "Xeroth-Atlas bibliographic index (atlas.xeroth.ai)"},
        ),
        timeout=15,
    ) as response:
        return response.read()


ARXIV_ID = re.compile(r"(?:[a-z-]+(?:\.[A-Z]{2})?/\d{7}|\d{4}\.\d{4,5})v\d+")


def due(found, today):
    """The arXiv papers whose licence and newest version were last looked up a week ago or never, oldest first."""
    from datetime import date, timedelta

    limit = (date.fromisoformat(today) - timedelta(days=7)).isoformat()
    return sorted(
        (k for k, v in found.items() if ARXIV_ID.fullmatch(k) and v.get("source_checked", "") <= limit),
        key=lambda k: (found[k].get("source_checked", ""), k),
    )


def licences(found, today, seconds):
    """Add each paper's licence and newest version, within the time allowed."""
    from email.utils import parsedate_to_datetime
    import time

    start = time.monotonic()
    for k in due(found, today):
        if time.monotonic() - start > seconds:
            break
        base = re.sub(r"v\d+$", "", k)
        try:
            text = arxiv("oai2?verb=GetRecord&metadataPrefix=arXivRaw&identifier=oai:arXiv.org:" + base).decode()
        except OSError as e:
            print("Licence lookup unavailable:", type(e).__name__, flush=True)
            break
        versions = re.findall(r'<version version="v(\d+)">\s*<date>([^<]*)</date>', text)
        if versions:
            number, day = max(versions, key=lambda v: int(v[0]))
            licence = re.search(r"<license>([^<]*)</license>", text)
            found[k] = {
                **found[k],
                "licence": licence[1] if licence else "",
                "latest": base + "v" + number,
                "latest_date": parsedate_to_datetime(day).date().isoformat(),
                "source_checked": today,
            }
        time.sleep(3)
    return found


# What the collections keep about a paper besides its title, so that a later run need not ask again.
DETAILS = ("authors", "published", "category", "licence", "latest", "latest_date", "source_checked", "compared", "unchanged")


def compare_versions(found, claims_of, seconds):
    """Where arXiv holds a newer version than Atlas read, which recorded passages stand in it word for word. What the time
    allowed does not reach waits for the next run."""
    import time

    start = time.monotonic()
    waiting = [k for k, v in found.items() if v.get("latest", k) != k and v.get("compared") != v["latest"] and k in claims_of]
    # Each run begins with another paper, so that a few that arXiv does not send never hold up the rest.
    first = int(time.time() // 1800) % max(1, len(waiting))
    for k in waiting[first:] + waiting[:first]:
        v = found[k]
        if time.monotonic() - start > seconds:
            break
        try:
            text = claim_record.source_text(arxiv("e-print/" + v["latest"]))
        except OSError as e:
            print("Newer version unavailable:", v["latest"], type(e).__name__, flush=True)
            continue
        found[k] = {**v, "compared": v["latest"], "unchanged": claim_record.unchanged_passages(claims_of[k], text) if text else None}
        time.sleep(3)
    return found


def paper_metadata(ids, previous, refresh=None):
    """Title, authors, first-version date and primary arXiv category, resolved once per exact arXiv version.

    With refresh, a day and the seconds allowed, also the licence and the newest version."""
    from urllib.parse import urlencode
    import xml.etree.ElementTree as ET
    import time

    found = {
        k: v for k, v in previous.items() if k in ids and isinstance(v, dict) and v.get("authors")
    }
    missing = sorted(ids - found.keys())
    for start in range(0, len(missing), 40):
        batch = missing[start : start + 40]
        query = urlencode({"id_list": ",".join(batch), "max_results": len(batch)})
        try:
            with urlopen(
                Request(
                    "https://export.arxiv.org/api/query?" + query,
                    headers={
                        "User-Agent": "Xeroth-Atlas bibliographic index (atlas.xeroth.ai)"
                    },
                ),
                timeout=15,
            ) as response:
                feed = ET.parse(response)
            for entry in feed.findall("{*}entry"):
                version = (entry.findtext("{*}id") or "").split("/abs/")[-1]
                title = " ".join((entry.findtext("{*}title") or "").split())
                if version in batch and title:
                    category = entry.find("{*}primary_category")
                    found[version] = dict(
                        title=title,
                        authors=[
                            " ".join((a.findtext("{*}name") or "").split())
                            for a in entry.findall("{*}author")
                        ],
                        published=(entry.findtext("{*}published") or "")[:10],
                        category=category.get("term") if category is not None else "",
                    )
        except (OSError, ET.ParseError) as e:
            print("Bibliographic lookup unavailable:", type(e).__name__, flush=True)
            break
        if start + 40 < len(missing):
            time.sleep(3)
    # A version arXiv did not answer for keeps whatever an earlier snapshot recorded.
    for k, v in previous.items():
        if k in ids and k not in found:
            found[k] = v if isinstance(v, dict) else dict(title=v)
    return licences(found, *refresh) if refresh else found


def version_read(pid, rows):
    """The exact arXiv version a paper's records were read from, however the reader wrote it.

    Folder names write an old arXiv name with an underscore, as in cond-mat_0408414."""
    name = pid.replace("_", "/")
    if not re.fullmatch(r"(?:[a-z.-]+/)?[0-9.]+", name):
        return None
    written = re.compile(rf"(?:.*(?:^|[\s:]))?(?:{re.escape(name)}|{re.escape(pid)})\s*(v[1-9][0-9]*)")
    found = (written.fullmatch(r.get("paper", "")) for r in rows)
    return next((name + m[1] for m in found if m), None)


NOTHING_ACCEPTED = dict(answers=[], refuted=[], disputed=[], letters={}, reports=[])


def project(root, commit, paper_index, store, previous_titles=None, *, errors=(), refresh=None, accepted=NOTHING_ACCEPTED, written=None):
    """The published collections of one research revision.

    accepted holds the answers that reviewers accepted on the site, and written the record files made from them."""
    written = written or {}
    groups, rows = {}, defaultdict(dict)
    tokens = defaultdict(set)
    totals = Counter()
    theorem_sources = defaultdict(list)
    # The public record holds the papers Atlas read and the proof work on them. Atlas's own research notes,
    # documents and the Aether1 archive stay in the private repository.
    files = paths(root, commit, ("aether2/records", "lean-agent/captain"))
    files.update({path: a["revision"] for path, a in written.items()})
    changed_since_handoff = set()
    if (
        subprocess.run(
            [
                "git",
                "-C",
                root,
                "merge-base",
                "--is-ancestor",
                RESEARCH_HANDOFF,
                commit,
            ],
            check=False,
        ).returncode
        == 0
    ):
        changed_since_handoff = set(
            subprocess.check_output(
                [
                    "git",
                    "-C",
                    root,
                    "diff",
                    "--no-renames",
                    "--name-only",
                    "-z",
                    RESEARCH_HANDOFF,
                    commit,
                ]
            )
            .decode()
            .split("\0")
        )

    def group(slug, family, title):
        groups.setdefault(slug, dict(slug=slug, family=family, title=title))
        return slug

    def add(slug, key, path, oid, kind, title, fields):
        if key in rows[slug]:
            raise ValueError(f"Duplicate record {slug}/{key}")
        limited = SENSITIVE.search(
            " ".join([path, title, *[str(v) for v in fields.values()]])
        )
        if limited:
            fields = {
                k: v
                for k, v in fields.items()
                if k in ("paper", "supersedes", "claim", "withdrawal", "type")
            }
            fields["availability"] = "Source inventory and provenance."
            title = path
        if not limited:
            links = set(fields.get("theorem_ids", []))
            for value in fields.values():
                if isinstance(value, str):
                    links.update(
                        re.findall(
                            r"https://prove2\.me/theorems/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b",
                            value,
                        )
                    )
            if links:
                fields["theorem_ids"] = sorted(links)
                for uid in sorted(links):
                    theorem_sources[uid].append({"group": slug, "record": key})
        suffix = digest(key.encode())[:8]
        rows[slug][key] = dict(
            key=key,
            suffix=suffix,
            path=path,
            blob=oid,
            kind=kind,
            title=title,
            fields=fields,
        )
        if (
            path in changed_since_handoff
            and files.get(path) == oid
            and groups[slug]["family"] != "Aether1 archive"
        ):
            rows[slug][key]["source_project"] = "atlas"
        if path in written:
            # The record of the accepted reading stands in for a file in the research repository.
            del rows[slug][key]["path"]
            rows[slug][key].update(source_project="atlas", record=accepted_work.pin(written[path]))
        totals[kind] += 1

    def textof(path):
        return (root / path).read_text(errors="replace")

    # A claim stays the paper's claim when only the record of something it rests on was replaced.
    record = claim_record.Record(paper_index)
    record.restore()
    missions = {}
    for path in sorted(files):
        m = re.fullmatch(r"lean-agent/captain/missions/([^/]+)/paper.txt", path)
        if m:
            pid = textof(path).strip().removeprefix("arXiv:").replace("/", "_")
            if re.fullmatch(r"[a-zA-Z0-9_.-]+", pid):
                missions[m[1]] = re.sub(r"v[0-9]+$", "", pid)
    versions = {pid: version_read(pid, paper["claims"] + paper["results"]) for pid, paper in paper_index.items()}
    titles = (
        paper_metadata(set(versions.values()) - {None}, previous_titles, refresh)
        if previous_titles is not None
        else {}
    )
    if refresh:
        titles = compare_versions(titles, {
            versions[pid]: [c for c in p["claims"] if c["id"].startswith("c") and not c.get("withdrawal")] for pid, p in paper_index.items() if versions[pid]}, refresh[1])
    result_files = {}
    for pid, paper in paper_index.items():
        slug = group(pid, "Papers", pid.replace("_", "/"))
        for kind, found in paper.items():
            for r in found:
                path = Path(r["file"]).relative_to(root).as_posix()
                f = {k: v for k, v in r.items() if k in FIELDS and v}
                if f.get("withdrawal"):
                    f["withdrawal"] = f["withdrawal"].replace(str(root) + "/", "")
                typ = (
                    "gap"
                    if r["id"].startswith("g")
                    else r.get("type") or ("claim" if kind == "claims" else "result")
                )
                title = next(
                    (
                        r[k]
                        for k in (
                            "title",
                            "statement",
                            "reason",
                            "finding",
                            "quantity",
                            "outcome",
                            "location",
                        )
                        if r.get(k)
                    ),
                    r["id"],
                )
                add(slug, kind + "/" + r["id"], path, files[path], typ, title[:230], f)
                if kind == "results":
                    parent = Path(path).parent
                    candidates = [("check output", str(parent / (r["id"] + ".check")))]
                    for label, name in (
                        ("calculation", r.get("code")),
                        ("artifact", r.get("artifact")),
                    ):
                        if isinstance(name, str) and name:
                            candidates.extend(
                                (label, str(base / name))
                                for base in (Path(), parent, parent.parent)
                            )
                    if r.get("replay_bundle"):
                        bundle = parent.parent / r["replay_bundle"]
                        candidates.extend(
                            ("proof replay", str(bundle / n))
                            for n in ("receipt.json", "Solution.lean", "checkers.json")
                        )
                    refs = list(
                        dict.fromkeys(
                            (label, name)
                            for label, name in candidates
                            if name in files
                            and name.startswith(str(parent.parent) + "/")
                        )
                    )
                    row = rows[slug][kind + "/" + r["id"]]
                    if refs and "availability" not in row["fields"]:
                        row["evidence"] = [
                            dict(
                                label=label,
                                key=str(Path(name).relative_to(parent.parent)),
                            )
                            for label, name in refs
                        ]
                        for _, name in refs:
                            result_files.setdefault(name, set()).add(row["key"])
                totals[kind + "_files"] += 1
        reader = root / "aether2/records" / pid / "READER.md"
        if reader.exists():
            paras = re.split(r"\n\s*\n", reader.read_text(errors="replace"))
            if (
                len(paras) > 1
                and re.search(r'[“"]', paras[1][:200])
                and not paras[1].startswith("|")
            ):
                groups[slug]["title"] = " ".join(paras[1].split())[:220]
        if versions[pid]:
            groups[slug]["paper_version"] = versions[pid]
    proc = subprocess.Popen(
        ["git", "-C", str(root), "cat-file", "--batch"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
    )

    def blob(oid):
        proc.stdin.write((oid + "\n").encode())
        proc.stdin.flush()
        size = int(proc.stdout.readline().split()[2])
        b = proc.stdout.read(size)
        proc.stdout.read(1)
        return b.decode(errors="replace")

    texts = defaultdict(dict)
    try:
        for historical, tree in ((False, files),):
            for path, oid in tree.items():
                if historical and files.get(path) == oid:
                    continue
                p = Path(path)
                if p.name in ("AGENTS.md", "CLAUDE.md") or p.name.startswith("."):
                    continue
                part = p.parts
                if not historical and part[:2] == ("aether2", "records"):
                    if (
                        len(part) == 5
                        and part[3] in ("claims", "results")
                        and re.fullmatch(r"[a-z]\d+\.txt", p.name)
                    ):
                        if part[3] + "/" + p.stem not in rows[part[2]]:
                            raise ValueError("Unindexed " + path)
                        continue
                    # Register scientific attachments where they support the paper; their owning source retains the bytes.
                    slug = group(part[2], "Papers", part[2])
                    key = "/".join(part[3:])
                    kind = (
                        "paper review"
                        if len(part) == 4 and p.suffix == ".md"
                        else "paper artifact"
                    )
                elif not historical and part[:2] == ("lean-agent", "captain"):
                    if len(part) < 4 or part[2] not in ("missions", "reviews"):
                        continue
                    mid = part[3]
                    pid = missions.get(mid)
                    if not pid:
                        continue  # proof work not tied to a paper Atlas read
                    slug = group(pid, "Papers", pid)
                    key = path
                    kind = (
                        "Captain review" if part[2] == "reviews" else "Captain mission"
                    )
                    if p.name == "meta.json":
                        meta = json.loads(blob(oid))
                        if pid and meta.get("name"):
                            groups[slug]["title"] = meta["name"]
                else:
                    continue
                f = {}
                title = key
                if (
                    kind in ("paper review", "paper artifact")
                    and p.suffix.lower() == ".md"
                ):
                    # These are Aether's assessments. Source manuscripts, quoted passages and data files remain at source.
                    if not set(part[3:-1]).intersection(
                        {"tex", "sources", "upstream", "papers", "pdf"}
                    ):
                        account = clean(blob(oid))
                        account = re.sub(
                            r"(?ms)^--- quote[^\n]*\n.*?^--- end quote[^\n]*",
                            "[Source quotation omitted.]",
                            account,
                        )
                        account = re.sub(
                            r'“[^”]{160,}”|(?<!\w)"[^"\n]{160,}"',
                            "[Source quotation omitted.]",
                            account,
                        )
                        if account:
                            title = heading(account, key)
                            f["account"] = account
                            if kind == "paper artifact":
                                kind = "research report"
                if kind == "paper review" and f.get("account"):
                    groups[slug].setdefault("readings", []).append(
                        {"key": key, "title": title}
                    )
                if kind == "paper artifact" and p.name == "source.json":
                    metadata = json.loads(blob(oid))
                    if isinstance(metadata, dict) and "arxiv" in metadata:
                        f.update(
                            {
                                k: v
                                for k, v in metadata.items()
                                if isinstance(v, str)
                                and (k == "arxiv" or re.fullmatch(r"[a-f0-9]{64}", v))
                            }
                        )
                if p.name == "checkers.json" and path in result_files:
                    report = json.loads(blob(oid))
                    beside = {n: blob(files[str(p.with_name(n))]) for n in ("receipt.json", "Solution.lean")}
                    f = second_check(report, json.loads(beside["receipt.json"]), beside["Solution.lean"])
                    title, kind = report["theorem"], "proof checkers"
                    for result in (rows[slug][k] for k in sorted(result_files[path])):
                        if result["fields"].get("theorem") != report["theorem"]:
                            raise ValueError(f"The checkers' result at {path} is about another theorem")
                        if "withdrawal" not in result["fields"]:
                            result["checked_by"] = {k: report[k] for k in ("kernels", "checked_at")}
                if p.name == "receipt.json":
                    rec = json.loads(blob(oid))
                    if isinstance(rec, dict) and rec.get("theorem_id"):
                        f = {
                            k: rec[k]
                            for k in (
                                "theorem",
                                "theorem_id",
                                "submission_id",
                                "contributor",
                                "toolchain",
                                "mathlib",
                                # The statement that the checkers compare the proof with, exactly as it was fixed.
                                "preamble",
                                "statement",
                                "accepted_at",
                                "verdict",
                                "mission",
                                "mission_id",
                                "recorded_at",
                                "solution_sha256",
                            )
                            if rec.get(k)
                        }
                        title = rec.get("theorem") or title
                        kind = "proof receipt"
                elif (
                    p.suffix.lower() == ".md" or p.name in ("FIX.txt", "VERIFY.txt")
                ) and kind not in ("paper artifact", "paper review", "research report"):
                    body = clean(blob(oid))
                    title = heading(body, path)
                    if "/rb/" in path:
                        # A reader given only the Lean statement says in words what it states.
                        kind = "blind reading"
                        title = "Blind reading of " + (
                            "the definitions" if p.stem == "DEF" else p.stem
                        )
                    if body:
                        f["account"] = body
                add(slug, key, path, oid, kind, title, f)
                row = rows[slug][key]
                public = "availability" not in row["fields"]
                if path in result_files and public:
                    row["results"] = sorted(result_files[path])
                if p.suffix in PUBLISHED_FILES and public:
                    ran = blob(oid)
                    text = ran if p.suffix == ".lean" else MACHINE_FOLDER.sub("", ran)
                    subject = titles.get(versions.get(slug), {}).get(
                        "title", groups[slug]["title"]
                    )
                    reason = withheld(path, text, subject)
                    if not reason and p.suffix == ".check" and quotes_paper(text):
                        reason = "It quotes the paper at length."
                    if reason:
                        row["withheld"] = reason
                    elif p.suffix == ".check":
                        row["check_output"] = text.strip()
                    else:
                        row["file"] = dict(
                            sha256=digest(text.encode()),
                            bytes=len(text.encode()),
                            license="Apache-2.0",
                        )
                        if text != ran:
                            row["file"]["original_sha256"] = digest(ran.encode())
                        texts[slug][key] = text
                elif not row["fields"]:
                    row["withheld"] = withheld(path)
                if p.name == "artifacts.json" and (part[0] == "research" or historical):
                    value = json.loads(blob(oid))

                    def locations(value):
                        if isinstance(value, list):
                            for item in value:
                                yield from locations(item)
                        elif isinstance(value, dict):
                            uri, sha256, generation = (
                                value.get("uri"),
                                value.get("sha256"),
                                value.get("generation"),
                            )
                            if (
                                isinstance(uri, str)
                                and re.fullmatch(
                                    r"gs://[a-z0-9.-]+/[A-Za-z0-9._/+~-]+", uri
                                )
                                and re.fullmatch(r"[0-9a-f]{64}", str(sha256))
                                and str(generation).isdigit()
                            ):
                                yield dict(
                                    uri=uri, sha256=sha256, generation=str(generation)
                                )
                            for item in value.values():
                                yield from locations(item)

                    pins = list(locations(value))
                    if pins and "availability" not in row["fields"]:
                        row["external_artifacts"] = pins
                if not historical and p.name == "Solution.lean":
                    refs = []
                    inputs = files.get(str(p.with_name("inputs.json")))
                    if inputs:
                        candidates = json.loads(blob(inputs))
                        if isinstance(candidates, list):
                            refs.extend(
                                (v.get("submission"), v.get("sha256"))
                                for v in candidates
                                if isinstance(v, dict)
                            )
                    receipt = files.get(str(p.with_name("receipt.json")))
                    if receipt:
                        v = json.loads(blob(receipt))
                        if isinstance(v, dict):
                            refs.append(
                                (v.get("submission_id"), v.get("solution_sha256"))
                            )
                            if (
                                v.get("contributor")
                                and row.get("file", {}).get("sha256")
                                == v.get("solution_sha256")
                            ):
                                row["file"]["author"] = v["contributor"]
                    for submission, sha256 in refs:
                        if (
                            re.fullmatch(
                                r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}",
                                submission or "",
                            )
                            and re.fullmatch(r"[0-9a-f]{64}", sha256 or "")
                            and digest(blob(oid).encode()) == sha256
                        ):
                            row["upstream"] = dict(
                                url="https://prove2.me/submissions/" + submission,
                                sha256=sha256,
                            )
                            break

    finally:
        proc.stdin.close()
        proc.wait()
    for g in groups.values():
        meta = titles.get(g.get("paper_version"))
        if meta and meta.get("title"):
            g["title"] = g["bibliographic_title"] = meta["title"]
            for k in DETAILS:
                # An empty list of unchanged passages says that every passage has changed.
                if meta.get(k) or meta.get(k) == []:
                    g[k] = meta[k]
    dates = {**claim_record.dated(root, commit, "aether2/records"), **{path: a["day"] for path, a in written.items()}}
    read = claim_record.placements(root / "aether2/error_claims.tsv")
    worked = claim_record.details(root / "aether2/error_details")
    title_of = lambda version: titles.get(version, {}).get("title") or (groups.get(claim_record.paper_slug(version)) or {}).get("title") or version

    def claim_of(key):
        """The claim that stands at this place now: its record, and the row that is published."""
        now = record.current(key)
        node = record.nodes.get(now)
        return node and dict(node=node, row=rows[now.split("/")[0]].get(now.split("/", 1)[1], {}))

    judged, tied, answered = accepted_work.apply_reviews(errors, accepted, title_of, claim_of, versions.get)
    worked = {k: {**worked.get(k, {}), **answered.get(k, {})} for k in {*worked, *answered}}
    hidden = lambda text: bool(SENSITIVE.search(text) or RESTRICTED_TOPIC.search(text))
    for slug, own in {**accepted_work.shorthands(accepted["answers"]), **connections.shorthands(root)}.items():
        if slug in groups:
            groups[slug]["shorthands"] = own
    for slug, found in paper_index.items():
        meta = titles.get(versions.get(slug), {})
        current = [r for r in found["claims"] if not r.get("withdrawal")]
        reported = claim_record.error_rows(judged, slug, current, read, worked, record, tied)
        claim_record.describe(
            rows[slug],
            record,
            slug,
            licence=claim_record.reuse(meta.get("licence")),
            errors=reported,
            dates=dates,
            path_of=lambda name: Path(name).relative_to(root).as_posix(),
            hidden=hidden,
            own=groups[slug].get("shorthands"),
        )
        accepted_work.place(rows[slug], record, slug, accepted["answers"])
        accepted_work.examined(rows[slug], slug, accepted, claim_of)
        gaps.settle(rows[slug], [a for a in accepted_work.done(accepted["answers"], "missing") if claim_record.paper_slug(a["job"]["paper"]) == slug])
        gaps.misses(rows[slug])
        if left := gaps.left_out(rows[slug]):
            groups[slug]["needs"] = store(left)
            groups[slug]["left_out"] = sum(i["results"] for i in left)
        if made := instructions.read_under(root, root / "aether2/records" / slug):
            groups[slug]["read_under"] = made
        for row in rows[slug].values():
            if "suffix" not in row:
                row["suffix"] = digest(row["key"].encode())[:8]
                totals[row["kind"]] += 1
    links, graph = connections.link_papers(rows, record, *connections.load(root), groups, hidden, accepted_work.links(accepted["answers"]), accepted_work.ruled(accepted))
    # A report that Atlas withdrew, or that reviewers found wrong, stays in the list with its reason and opens no work.
    findings = [e for e in judged if not e.get("withdrawal")]
    jobs = open_work.open_work(groups, rows, links, graph, findings, open_work.table(root / "aether2/papers.tsv"), open_work.table(root / "aether2/wanted.tsv"), accepted["answers"])
    packed = []
    for i, slug in enumerate(sorted(k for k in groups if rows[k])):
        meta = groups[slug]
        group_rows = sorted(rows[slug].values(), key=lambda r: r["suffix"])
        if len(set(r["suffix"] for r in group_rows)) != len(group_rows):
            raise ValueError("Record identity collision in " + slug)
        meta["identity"] = digest(slug.encode())[:24]
        meta["counts"] = dict(Counter(r["kind"] for r in group_rows))
        meta["withdrawn_claims"] = sum(
            r["kind"] == "claim" and bool(r["fields"].get("withdrawal"))
            for r in group_rows
        )
        meta["withdrawn"] = sum(bool(r["fields"].get("withdrawal")) for r in group_rows)
        # Values of one table are counted once, under their table.
        meta["values"] = sum(bool(r.get("part_of")) for r in group_rows)
        meta["count"] = len(group_rows)
        if links.get(slug):
            meta["links"] = store(links[slug])
        meta["locator_only"] = sum(
            (not r["fields"] or set(r["fields"]) == {"availability"})
            and not (
                r.get("file")
                or r.get("upstream")
                or r.get("external_artifacts")
                or r.get("check_output")
            )
            for r in group_rows
        )

        # File texts have their own objects, so that a page listing the records stays small.
        meta["files"] = []
        pack, size = {}, 0
        for key, text in [*sorted(texts[slug].items()), (None, "")]:
            if pack and (key is None or size + len(text) > FILE_LIMIT):
                obj = store(pack)
                meta["files"].append(obj)
                for k in pack:
                    rows[slug][k]["file"]["object"] = obj
                pack, size = {}, 0
            if key is not None:
                pack[key] = text
                size += len(text)
        meta["parts"] = []
        vocab = words(slug + " " + meta["title"] + " " + meta["family"])
        page_index = defaultdict(list)
        for j in range(0, len(group_rows), 96):
            page = group_rows[j : j + 96]
            obj = store(page)
            meta["parts"].append([page[-1]["suffix"], obj, len(page)])
            page_words = set()
            for r in page:
                page_words.update(
                    words(
                        r.get("path", "")
                        + " "
                        + r["title"]
                        + " "
                        + r["kind"]
                        + " "
                        + " ".join(str(v) for v in r["fields"].values())
                    )
                )
            vocab.update(page_words)
            if len(group_rows) > 384:
                page_words.update("kind:" + r["kind"] for r in page)
                page_words.update(
                    "state:"
                    + ("withdrawn" if r["fields"].get("withdrawal") else "current")
                    for r in page
                )
                for w in page_words:
                    page_index[w].append(j // 96)
        if page_index:
            meta["search"] = store(page_index)
        for w in vocab:
            tokens[w].add(i)
        packed.append(meta)
    if len(set(g["identity"] for g in packed)) != len(packed):
        raise ValueError("Collection identity collision")
    buckets = defaultdict(dict)
    for w, idx in tokens.items():
        buckets[digest(w.encode())[:2]][w] = sorted(idx)
    return dict(
        version=1,
        theorem_sources=dict(theorem_sources),
        commit=commit,
        archive=ARCHIVE,
        counts=dict(totals),
        coverage=dict(
            records=sum(g["count"] for g in packed),
            locator_only=sum(g["locator_only"] for g in packed),
        ),
        groups=packed,
        index={k: store(v) for k, v in buckets.items()},
        # What went in, kept so that the same collections can be made again, and the list of errors as the reviews leave it.
        errors=store(list(errors)),
        accepted=accepted_pages(accepted, store),
        findings=store(judged),
        graph=store(graph),
        jobs=store(jobs),
        # The texts that Atlas's own reader works under, and how each text did on known faults.
        instructions=store(instructions.texts(root, lambda t: MACHINE_FOLDER.sub("", t))),
        measured=store(instructions.runs(root)),
        find=claim_record.search_index(packed, rows, store),
    )


def accepted_pages(accepted, store):
    """The accepted answers fifty to an object, so that a new answer changes one object. The last holds what was refuted, what is
    disputed, what the authors were told and the errors that researchers reported."""
    answers = accepted["answers"]
    return [*(store(answers[i : i + 50]) for i in range(0, len(answers), 50)), store(dict(refuted=accepted["refuted"], disputed=accepted["disputed"], letters=accepted["letters"], **({"reports": accepted["reports"]} if accepted.get("reports") else {})))]


PUBLISHED = "https://archive.atlas.xeroth.ai/collections/aether/"


def packed(obj):
    data = gzip.compress(encode(obj), compresslevel=6, mtime=0)
    return digest(data), data


def today():
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).date().isoformat()


def published(key):
    import time

    for attempt in range(4):
        try:
            with urlopen(Request(PUBLISHED + key + ".gz", headers={"User-Agent": "Xeroth-Atlas-corpus"}), timeout=90) as res:
                return json.loads(gzip.decompress(res.read()))
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2**attempt)


def published_errors(head):
    return published(head["errors"]) if head.get("errors") else []


def published_accepted(head):
    """The accepted answers that the published collections were made from."""
    pages = [published(key) for key in head.get("accepted", [])]
    return dict(answers=[a for page in pages[:-1] for a in page], **pages[-1]) if pages else NOTHING_ACCEPTED


def unchanged(head, commit, version, errors, titles, accepted):
    """Whether the published collections already hold this revision, these errors, these answers and recent paper details."""
    return (
        head.get("commit") == commit
        and head.get("exporter") == version
        and head.get("errors") == packed(errors)[0]
        and head.get("accepted") == accepted_pages(accepted, lambda o: packed(o)[0])
        and not due(titles, today())
    )


def service(origin, headers):
    """Requests to the site's private publishing routes, tried again when the service is briefly unavailable."""
    from urllib.error import HTTPError
    import time

    def request(path, data=None, extra=None):
        for attempt in range(4):
            try:
                with urlopen(
                    Request(
                        origin + "/internal/aether/" + path,
                        data=data,
                        headers={**headers, **(extra or {})},
                        method="GET" if data is None else "PUT",
                    ),
                    timeout=90,
                ) as response:
                    return response.read()
            except HTTPError as err:
                if err.code < 500 or attempt == 3:
                    raise
            except OSError:
                if attempt == 3:
                    raise
            time.sleep(2**attempt)

    return request


def inputs(head, request):
    """The reported errors, the paper details and the accepted answers that a projection needs besides the research revision."""
    listed, known = json.loads(request("accepted")), {a["revision"]: a for a in published_accepted(head)["answers"]}
    accepted = dict(answers=[known.get(revision) or json.loads(request("accepted/" + revision)) for _, revision in listed["answers"]], refuted=listed["refuted"], disputed=listed["disputed"], letters=listed["letters"], reports=listed.get("reports", []))
    try:
        errors = json.loads(request("errors"))["errors"]
    except OSError as err:
        # A ledger that cannot be read must not empty the published list of errors.
        print("Reported errors unavailable:", type(err).__name__, flush=True)
        errors = published_errors(head)
    return errors, json.loads(request("titles")), accepted


def current(head, commit, origin, headers):
    return unchanged(head, commit, exporter(), *inputs(head, service(origin, headers)))


def sync(root, commit, origin, headers, *, index=None):
    request = service(origin, headers)
    prior = json.loads(request("head"))
    errors, titles, accepted = inputs(prior, request)
    version = exporter()
    if unchanged(prior, commit, version, errors, titles, accepted):
        return
    if index is None:
        sys.path.insert(0, str(root / "aether"))
        from dependencies import index
    from tempfile import TemporaryDirectory

    with TemporaryDirectory(dir=root.parent) as tmp:
        folder = Path(tmp)

        def store(obj):
            key, data = packed(obj)
            (folder / key).write_bytes(data)
            return key

        # The checkout is a temporary copy. The papers that researchers read are added to it as record files.
        written = accepted_work.write_records(root / "aether2/records", accepted["answers"])
        manifest = project(
            root,
            commit,
            index(root / "aether2/records"),
            store,
            titles,
            errors=errors,
            # Two minutes for each kind of look-up: a run that the job's own limit cuts off would publish nothing.
            refresh=(today(), 120),
            accepted=accepted,
            written=written,
        )
        manifest["previous"] = prior.get("snapshot")
        manifest["exporter"] = version
        # A part that this run made is not in the archive yet.
        earlier_states.note(manifest, lambda key: json.loads(gzip.decompress((folder / key).read_bytes())) if (folder / key).exists() else published(key), store)
        snapshot = store(manifest)
        old = set(prior.get("objects", []))
        new = sorted(p for p in folder.iterdir() if p.name not in old)
        print(
            f"Aether {commit[:10]}: {len(manifest['groups'])} collections, {len(new)} changed objects",
            flush=True,
        )

        def put(p):
            request("objects/" + p.name, p.read_bytes())

        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(put, new))
        head = dict(
            commit=commit,
            exporter=version,
            snapshot=snapshot,
            errors=manifest["errors"],
            accepted=manifest["accepted"],
            objects=sorted(p.name for p in folder.iterdir()),
        )
        request("head", encode(head), {"x-atlas-base": prior.get("snapshot", "")})
        print("Published Aether corpus", snapshot, flush=True)
