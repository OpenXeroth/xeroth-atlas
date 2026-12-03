"""Publish the scientific collections identified by Aether's project records guide."""

from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import gzip
import ast
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.request import Request, urlopen

ARCHIVE = "640d11edf4d9dd01c37ab347ce3a577c836dd107"
RESEARCH_HANDOFF = "e83d5537bf72a593396dd46d523b7a4607e1a68a"
CURRENT = (
    "research",
    "cards",
    "reference",
    "formal",
    "field_maps",
    "aether/physics",
    "agentx",
    "competition",
    "docs",
    "lean-agent/docs",
    "lean-agent/proofs",
    "lean-agent/replay",
    "aether2/not_reproduced.md",
)
HISTORIC = (
    "field_maps",
    "docs/measurements",
    "docs/reports",
    "pre_registrations",
    "run_plans",
    "sources",
    "corpora",
    "admissions",
    "research",
    "cards",
    "formal",
    "docs/operator_programme",
    "docs/scattering_research_programme",
    "docs/plans",
    "competition",
    "history",
)
# Source quotations, executable inputs, numerical arrays and external proof bodies stay at source.
FIELDS = set(
    """statement applies location paper premises regime supersedes reason claim type theorem proposal
title correspondence note source definition quantity units depends_on range compiled replay_digest receipt_digest
reasoning review source_check comparison_record interpretation observed comparison_rule comparison operator
comparison_basis independence_evidence artifact_digest uncertainty claim_dataset claim_value interval_type measured
measured_source measured_dataset lineage source_digest reported_value qualification outcome study finding computed
related_source observable version_note historical_evidence method reading contrast assessment diagnostic controls
precision validation observation version scope_review sources source_span printed_form test mission origin result
implementation replay_bundle artifact expect support_digests withdrawal""".split()
)
SENSITIVE = re.compile(
    r"\b(?:weapon(?:ization|isation|s)?|warhead|missiles?|munition|pathogen|virulence|bioweapon|malware|exploit chain|remote code execution|synthesis screening)\b",
    re.I,
)


# Publish original calculator programs from numerical research areas. Scripts with
# external I/O, embedded datasets or unclear attribution retain their private source.
NUMERICAL_SUBJECT = re.compile(
    r"astronom|cosmolog|galax|interferomet|black hole|gravit|quantum|optical|optics|"
    r"thermodynamic|conductivity|dielectric|mathematical|super.resolution|benford|"
    r"stochastic|integral equation|radiative transfer|spectral|exoplanet|glaci|sea ice|"
    r"calibration|snow|crystal|gibbs|scattering|polariz|sampling theorem",
    re.I,
)
CHECK_LINE = re.compile(
    r"^(?:shared dataset:|paper's own data:|independence unverified:|declared independent:|NO PRINTED NUMERICAL TARGET|[\w.() -]+: (?:REPRODUCED|NOT REPRODUCED|NOT_REPRODUCED)\b)"
)
RESTRICTED_TOPIC = re.compile(
    r"\b(?:military|ballistic|attack|targeting|firearm|explosive|munitions?|pathogens?|virus|viruses|viral|vaccine|viral vector|bacteria|bacterial|genome|biological agent|missiles?|tactical|combat|malware|vulnerabilit\w*|intrusion|shellcode|exploit\w*|synthesis screening|radiological dispersal)\b",
    re.I,
)
NUMERICAL_MODULES = set(
    "math cmath statistics fractions decimal itertools functools collections operator typing dataclasses numpy scipy sympy mpmath random __future__".split()
)


def original_calculator(text, subject):
    if (
        not NUMERICAL_SUBJECT.search(subject)
        or SENSITIVE.search(subject + " " + text)
        or RESTRICTED_TOPIC.search(subject + " " + text)
    ):
        return False
    if len(text) > 32000 or "\ufffd" in text:
        return False
    if re.search(
        r"https?://|copyright|SPDX|license|/home/|/Users/|/mnt/|\b(?:open|exec|eval|compile|__import__|getattr|load|save|tofile|fromfile|ctypeslib|f2py)\s*\(|(?:[+-]?[\d.]+\s*,\s*){16}",
        text,
        re.I,
    ):
        return False
    try:
        nodes = list(ast.walk(ast.parse(text)))
    except (SyntaxError, ValueError, RecursionError):
        return False
    for node in nodes:
        if isinstance(node, ast.Import):
            if any(a.name.split(".")[0] not in NUMERICAL_MODULES for a in node.names):
                return False
        if isinstance(node, ast.ImportFrom) and (
            node.level or (node.module or "").split(".")[0] not in NUMERICAL_MODULES
        ):
            return False
        if (
            isinstance(node, ast.Constant)
            and isinstance(node.value, (str, bytes))
            and len(node.value) > 800
        ):
            return False
    return True


def digest(b):
    return hashlib.sha256(b).hexdigest()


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


def paper_titles(ids, previous):
    """Resolve bibliographic titles once per exact arXiv version."""
    from urllib.parse import urlencode
    import xml.etree.ElementTree as ET
    import time

    titles = {k: v for k, v in previous.items() if k in ids}
    missing = sorted(ids - titles.keys())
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
                    titles[version] = title
        except (OSError, ET.ParseError) as e:
            print("Bibliographic lookup unavailable:", type(e).__name__, flush=True)
            break
        if start + 40 < len(missing):
            time.sleep(3)
    return titles


def project(root, commit, paper_index, store, previous_titles=None):
    groups, rows = {}, defaultdict(dict)
    tokens = defaultdict(set)
    totals = Counter()
    theorem_sources = defaultdict(list)
    files = paths(root, commit, (*CURRENT, "aether2/records", "lean-agent/captain"))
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
    archived = paths(root, ARCHIVE, HISTORIC)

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
        totals[kind] += 1

    def textof(path):
        return (root / path).read_text(errors="replace")

    missions = {}
    for path in sorted(files):
        m = re.fullmatch(r"lean-agent/captain/missions/([^/]+)/paper.txt", path)
        if m:
            pid = textof(path).strip().removeprefix("arXiv:").replace("/", "_")
            if re.fullmatch(r"[a-zA-Z0-9_.-]+", pid):
                missions[m[1]] = re.sub(r"v[0-9]+$", "", pid)
    versions = {
        pid: next(
            (
                r["paper"].removeprefix("arXiv:")
                for r in paper["claims"] + paper["results"]
                if re.fullmatch(
                    r"(?:arXiv:)?(?:[a-z.-]+/)?[0-9.]+v[0-9]+", r.get("paper", "")
                )
            ),
            None,
        )
        for pid, paper in paper_index.items()
    }
    titles = (
        paper_titles(set(versions.values()) - {None}, previous_titles)
        if previous_titles is not None
        else {}
    )
    result_files = {}
    for pid, paper in paper_index.items():
        slug = group(pid, "Papers", pid.replace("_", "/"))
        for kind, found in paper.items():
            for r in found:
                path = Path(r["file"]).relative_to(root).as_posix()
                f = {k: v for k, v in r.items() if k in FIELDS and v}
                if f.get("withdrawal"):
                    f["withdrawal"] = f["withdrawal"].replace(str(root) + "/", "")
                typ = r.get("type") or (
                    "gap"
                    if r["id"].startswith("g")
                    else "claim"
                    if kind == "claims"
                    else "result"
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
                            for n in ("receipt.json", "Solution.lean")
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

    # Exact first-party implementations accompanying the null-cone calculation and local proof.
    retained_code = {
        "daeea5bd09f7463f7b478212c2dc8f086ac7aa43",
        "9017118abb3500f51f93e3e9b80367db18048575",
        "afe3b112719fbd49fcad280b18eebd1eb28c0301",
    }

    try:
        for historical, tree in ((False, files), (True, archived)):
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
                    slug = (
                        group(pid, "Papers", pid)
                        if pid
                        else group(
                            "captain-" + mid, "Captain reviews", "Captain " + mid
                        )
                    )
                    key = path
                    kind = (
                        "Captain review" if part[2] == "reviews" else "Captain mission"
                    )
                    if mid == "README.md":
                        slug = group(
                            "work-captain",
                            "Research collections",
                            "Captain paper reviews",
                        )
                    if p.name == "meta.json":
                        meta = json.loads(blob(oid))
                        if pid and meta.get("name"):
                            groups[slug]["title"] = meta["name"]
                else:
                    prefix = next(
                        (
                            x
                            for x in (HISTORIC if historical else CURRENT)
                            if path == x or path.startswith(x + "/")
                        ),
                        None,
                    )
                    if not prefix:
                        continue
                    parts = path[len(prefix) + 1 :].split("/")
                    section = prefix
                    if (
                        prefix in ("docs", "research", "agentx", "field_maps")
                        and len(parts) > 1
                    ):
                        section += "/" + parts[0]
                        if prefix == "research" and len(parts) > 2:
                            section += "/" + parts[1]
                    slug = group(
                        ("archive-" if historical else "work-")
                        + section.replace("/", "--"),
                        "Aether1 archive" if historical else "Research collections",
                        section,
                    )
                    key = path
                    kind = "historical source" if historical else "research source"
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
                                "mathlib",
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
                    (p.suffix.lower() == ".md" or p.name in ("FIX.txt", "VERIFY.txt"))
                    and kind
                    not in ("paper artifact", "paper review", "research report")
                    and "/rb/" not in path
                ):
                    body = clean(blob(oid))
                    title = heading(body, path)
                    if body:
                        f["account"] = body
                add(slug, key, path, oid, kind, title, f)
                row = rows[slug][key]
                if (
                    not historical
                    and path in result_files
                    and "availability" not in row["fields"]
                ):
                    row["results"] = sorted(result_files[path])
                    subject = titles.get(versions.get(slug), groups[slug]["title"])
                    if p.suffix in (".check", ".py"):
                        text = blob(oid)
                        if (
                            p.suffix == ".check"
                            and len(text) <= 32000
                            and not SENSITIVE.search(subject + " " + text)
                            and not RESTRICTED_TOPIC.search(subject + " " + text)
                            and clean(text) == text.strip()
                            and not re.search(
                                r'https?://[^\s]*@|--- quote|BEGIN .*KEY|[“"][^”"\n]{160}',
                                text,
                            )
                            and all(
                                CHECK_LINE.match(line)
                                for line in text.strip().splitlines()
                            )
                        ):
                            row["check_output"] = text.strip()
                        elif p.suffix == ".py" and original_calculator(text, subject):
                            row["file"] = dict(
                                text=text,
                                sha256=digest(text.encode()),
                                license="Apache-2.0",
                            )
                original_math = (
                    part[0] in ("reference", "cards") and p.suffix == ".py"
                ) or (
                    part[0] == "formal"
                    and (
                        p.suffix == ".lean"
                        or p.name in ("lean-toolchain", "lakefile.toml")
                    )
                )
                if original_math and "availability" not in row["fields"]:
                    code = blob(oid)
                    if len(code.encode()) < 256000 and not SENSITIVE.search(code):
                        row["file"] = dict(
                            text=code,
                            sha256=digest(code.encode()),
                            license="Apache-2.0",
                        )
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
                if oid in retained_code:
                    text = blob(oid)
                    row["file"] = dict(
                        text=text, sha256=digest(text.encode()), license="Apache-2.0"
                    )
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
        if g.get("paper_version") in titles:
            g["title"] = g["bibliographic_title"] = titles[g["paper_version"]]
    packed = []
    for i, slug in enumerate(sorted(k for k in groups if rows[k])):
        meta = groups[slug]
        group_rows = sorted(rows[slug].values(), key=lambda r: r["suffix"])
        if len(set(r["suffix"] for r in group_rows)) != len(group_rows):
            raise ValueError("Record identity collision in " + slug)
        meta["identity"] = digest(slug.encode())[:24]
        meta["counts"] = dict(Counter(r["kind"] for r in group_rows))
        meta["withdrawn"] = sum(bool(r["fields"].get("withdrawal")) for r in group_rows)
        study = re.fullmatch(
            r"work-research--(experiments|candidates|evidence)--(.+)", slug
        )
        if study:
            family, name = study.groups()
            readme = rows[slug].get(f"research/{family}/{name}/README.md")
            info = dict(
                category={
                    "experiments": "Admitted experiment",
                    "evidence": "Research evidence",
                    "candidates": "Research candidate",
                }[family]
            )
            if readme:
                info.update(key=readme["key"], title=readme["title"])
                for label in ("Status", "Last assessed", "Execution order"):
                    line = re.search(
                        r"(?mi)^\|\s*" + label + r"\s*\|\s*([^|\n]+)\|",
                        readme["fields"].get("account", ""),
                    )
                    if line:
                        info[label.lower().replace(" ", "_")] = line[1].strip()
            meta["study"] = info
        meta["count"] = len(group_rows)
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
                        r["path"]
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
    )


def sync(root, commit, origin, headers, *, index=None):
    base = origin + "/internal/aether/"

    def request(path, data=None, extra=None):
        from urllib.error import HTTPError
        import time

        for attempt in range(4):
            try:
                with urlopen(
                    Request(
                        base + path,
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

    prior = json.loads(request("head"))
    # A projection format change must also rebuild an unchanged source revision.
    version = digest(Path(__file__).read_bytes())
    if prior.get("commit") == commit and prior.get("exporter") == version:
        return
    if index is None:
        sys.path.insert(0, str(root / "aether"))
        from dependencies import index
    from tempfile import TemporaryDirectory

    with TemporaryDirectory(dir=root.parent) as tmp:
        folder = Path(tmp)

        def store(obj):
            data = gzip.compress(encode(obj), compresslevel=6, mtime=0)
            key = digest(data)
            (folder / key).write_bytes(data)
            return key

        manifest = project(
            root,
            commit,
            index(root / "aether2/records"),
            store,
            json.loads(request("titles")),
        )
        manifest["previous"] = prior.get("snapshot")
        manifest["exporter"] = version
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
            objects=sorted(p.name for p in folder.iterdir()),
        )
        request("head", encode(head), {"x-atlas-base": prior.get("snapshot", "")})
        print("Published Aether corpus", snapshot, flush=True)


def main():
    import argparse
    import tempfile
    from sync_proof_returns import git

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", type=Path, required=True)
    parser.add_argument("--scratch", type=Path, required=True)
    parser.add_argument("--key", type=Path, required=True)
    parser.add_argument("--origin", default="https://atlas.xeroth.ai")
    args = parser.parse_args()
    repo = args.repository
    git(
        repo,
        "fetch",
        "--quiet",
        "--no-write-fetch-head",
        "origin",
        "+refs/heads/main:refs/atlas/corpus-main",
    )
    commit = git(repo, "rev-parse", "refs/atlas/corpus-main")
    origin = args.origin.rstrip("/")
    headers = {
        "Authorization": "Bearer " + args.key.read_text().strip(),
        "User-Agent": "Xeroth-Atlas-corpus",
    }
    with urlopen(
        Request(origin + "/internal/aether/head", headers=headers), timeout=60
    ) as res:
        head = json.load(res)
    if head.get("commit") == commit and head.get("exporter") == digest(
        Path(__file__).read_bytes()
    ):
        req = Request(
            origin + "/internal/aether/observed",
            method="PUT",
            data=b"",
            headers={**headers, "x-atlas-base": head["snapshot"]},
        )
        with urlopen(req, timeout=60) as response:
            response.read()
        print("Atlas corpus current at", commit, flush=True)
        return
    with tempfile.TemporaryDirectory(dir=args.scratch) as tmp:
        checkout = Path(tmp) / "source"
        git(repo, "worktree", "add", "--quiet", "--detach", str(checkout), commit)
        try:
            sync(checkout, commit, origin, headers)
        finally:
            git(repo, "worktree", "remove", "--force", str(checkout))


if __name__ == "__main__":
    main()
