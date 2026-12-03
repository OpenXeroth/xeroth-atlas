"""Read public Prove2Me results for the exact theorem identities recorded by Aether."""

from collections import defaultdict
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from uuid import UUID


def git(repo, *args):
    return subprocess.check_output(
        ["git", "--git-dir", str(repo), *args], text=True
    ).strip()


def stamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def historical_targets(root, captain):
    """Find retained receipts and public proposal locators for the Captain missions."""
    base = root / "lean-agent/captain"
    receipts = []
    proposals = []
    readbacks = defaultdict(lambda: defaultdict(list))

    def mission_source(directory):
        paper = directory / "paper.txt"
        if paper.is_file():
            group = re.sub(r"v[0-9]+$", "", paper.read_text().strip().removeprefix("arXiv:").replace("/", "_"))
            return {"group": group, "record": paper.relative_to(root).as_posix()}
        # The first Captain missions have a description and their own published collection.
        description = directory / "description.md"
        if description.is_file():
            return {"group": "captain-" + directory.name, "record": description.relative_to(root).as_posix()}
        return None

    def register(proposal, source, folder):
        metadata = json.loads(proposal.read_bytes())
        pid = str(UUID(metadata["proposal"]))
        proposals.append((pid, source))
        items = metadata.get("items", {})
        if isinstance(items, dict):
            for path in sorted((folder / "rb").glob("*.md")):
                item = items.get(path.stem)
                if isinstance(item, str):
                    readbacks[pid][str(UUID(item))].append(
                        {
                            "group": source["group"],
                            "record": path.relative_to(root).as_posix(),
                        }
                    )

    for path in sorted((root / "lean-agent").glob("**/receipt.json")):
        name = path.relative_to(root).as_posix()
        if not (
            name.startswith("lean-agent/proofs/")
            or name.startswith("lean-agent/captain/missions/")
        ):
            continue
        d = json.loads(path.read_bytes())
        if not all(
            d.get(k) for k in ("theorem", "theorem_id", "mathlib", "solution_sha256")
        ):
            continue
        solution = path.parent / "Solution.lean"
        if (
            not solution.is_file()
            or hashlib.sha256(solution.read_bytes()).hexdigest() != d["solution_sha256"]
        ):
            continue
        if name.startswith("lean-agent/proofs/"):
            group = "work-lean-agent--proofs"
        else:
            source = mission_source(path.parents[2])
            if source is None:
                continue
            group = source["group"]
        receipts.append(
            (
                d["theorem"],
                d["theorem_id"],
                d["mathlib"],
                {"group": group, "record": name},
            )
        )
    for directory in sorted((base / "missions").iterdir()):
        source = mission_source(directory)
        if source is None:
            continue
        proposal = directory / "proposal.json"
        if not proposal.is_file() and captain:
            proposal = captain / "batch" / directory.name / "proposal.json"
        if proposal.is_file():
            register(proposal, source, directory)
    for description in sorted((base / "reviews").glob("m[0-9]*/description.txt")):
        proposal = (
            captain / description.parent.name / "proposal.json" if captain else None
        )
        if proposal and proposal.is_file():
            register(
                proposal,
                {
                    "group": "captain-" + description.parent.name,
                    "record": description.relative_to(root).as_posix(),
                },
                description.parent,
            )
    if captain:
        known = {pid for pid, _ in proposals}
        for path in sorted(captain.rglob("proposal.json")):
            # A working proposal is private. Only its confirmed public mission
            # and targets can become a source for the public feed.
            pid = str(UUID(json.loads(path.read_bytes())["proposal"]))
            if pid not in known:
                proposals.append((pid, None))
                known.add(pid)
    return receipts, proposals, readbacks


def legacy_missions():
    path = Path(__file__).with_name("legacy_missions.json")
    return json.loads(path.read_text())


def collect(root, revision, previous, captain=None, cited_sources=None, *, read=None, index=None):
    if read is None or index is None:
        sys.path[:0] = [str(root / "aether"), str(root / "lean-agent")]
        import dependencies
        import p2m
        p2m.tok()
        read, index = p2m.call, dependencies.index

    def get(path):
        for attempt in range(4):
            status, body = read(path)
            if status == 200 and isinstance(body, dict):
                return body
            if status == 400 and path.startswith("/theorems?"):
                return {
                    "theorems": []
                }  # Long search expressions can exceed the batch API limits.
            if status in {404, 410} or (
                status == 403 and path.startswith("/mission-proposals/")
            ):
                return {}
            if status != 429 and status < 500:
                break
            time.sleep(5 * (attempt + 1))
        raise RuntimeError(f"Prove2Me HTTP {status} reading {path.split('?')[0]}")

    candidates = []
    for paper in index(root / "aether2/records").values():
        for row in paper["results"]:
            if (
                row.get("type") != "proof"
                or row.get("withdrawal")
                or not re.fullmatch(
                    r"(?:[0-9]{4}\.[0-9]{4,5}|[a-z.-]+/[0-9]{7})v[0-9]+",
                    row.get("paper", ""),
                )
            ):
                continue
            rec = None
            if row.get("replay_bundle"):
                data = (
                    Path(row["file"]).parents[1] / row["replay_bundle"] / "receipt.json"
                ).read_bytes()
                if hashlib.sha256(data).hexdigest() != row.get("receipt_digest"):
                    raise ValueError("Aether receipt changed during read")
                rec = json.loads(data)
                if rec["theorem"] != row.get("theorem"):
                    raise ValueError("Receipt names a different target")
            if rec or row.get("proposal"):
                candidates.append((row, rec))

    receipts, captain_proposals, readbacks = historical_targets(root, captain)
    registry = legacy_missions()
    # Local files supply provenance. The frozen public register determines which missions to read.
    sources_by_proposal = defaultdict(list)
    for pid, source in captain_proposals:
        if source and source not in sources_by_proposal[pid]:
            sources_by_proposal[pid].append(source)
    with ThreadPoolExecutor(max_workers=4) as pool:
        proposals = sorted(registry)

        def mission(pid):
            d = get("/mission-proposals/" + pid)
            d = d.get("proposal", d)
            if d.get("visibility") != "public" or not d.get("mission_id"):
                return None, {}, {}
            if d.get("id") != pid or d["mission_id"] != registry[pid]:
                raise ValueError("Public proposal or mission identity changed")
            targets = {
                i["theorem_name"]: (i["theorem_id"], d["env"])
                for i in d["items"]
                if i.get("kind") == "reference"
                and i.get("theorem_id")
                and i.get("theorem_name")
            }

            item_names = {
                i["id"]: i["theorem_name"]
                for i in d["items"]
                if i.get("kind") == "reference" and i.get("theorem_name") in targets
            }
            return str(UUID(d["mission_id"])), targets, item_names

        public = dict(zip(proposals, pool.map(mission, proposals), strict=True))
        missions = {pid: items for pid, (_, items, _) in public.items()}
        targets = {}
        for r, rec in candidates:
            name = r["theorem"]
            identity = (
                (rec["theorem_id"], rec["mathlib"])
                if rec
                else missions.get(r["proposal"], {}).get(name)
            )
            if not identity:
                continue
            uid, env = identity
            target = targets.setdefault(
                str(UUID(uid)), dict(theorem=name, environment=env, papers=[])
            )
            if (target["theorem"], target["environment"]) != (name, env):
                raise ValueError("Conflicting target identity")
            target["papers"].append(
                dict(
                    paper=r["paper"],
                    result=r["id"],
                    claims=re.findall(r"\bc[0-9]+\b", r.get("claim", "")),
                )
            )
        target_missions = defaultdict(set)
        for pid, (mission_id, entries, _) in public.items():
            for name, (uid, env) in entries.items():
                target_missions[str(UUID(uid))].add(mission_id)
                for source in sources_by_proposal.get(pid) or [None]:
                    receipts.append((name, uid, env, source))
        for pid, by_item in readbacks.items():
            if pid not in public:
                continue
            _, mission_targets, item_names = public[pid]
            for item, paths in by_item.items():
                name = item_names.get(item)
                if name:
                    uid, env = mission_targets[name]
                    receipts.extend((name, uid, env, source) for source in paths)
        for name, uid, env, source in receipts:
            target = targets.setdefault(
                str(UUID(uid)), dict(theorem=name, environment=env, papers=[])
            )
            if (target["theorem"], target["environment"]) != (name, env):
                raise ValueError("Conflicting retained theorem identity")
            sources = target.setdefault("sources", [])
            if source and source not in sources:
                sources.append(source)
            if uid in target_missions:
                target["missions"] = sorted(target_missions[uid])
        # An Aether review can cite a theorem without a paper-register proof row.
        cited_sources = cited_sources or {}

        def cited_target(uid):
            t = get("/theorems/" + str(UUID(uid)))
            if not t or t.get("visibility") != "public" or t.get("deprecated_at"):
                return None
            if t["theorem_id"] != uid:
                raise ValueError("Cited theorem identity mismatch")
            return t

        uncached = sorted(cited_sources.keys() - targets.keys())
        observed = dict(zip(uncached, pool.map(cited_target, uncached), strict=True))
        for uid, sources in cited_sources.items():
            if uid not in targets:
                t = observed[uid]
                if not t:
                    continue
                targets[uid] = dict(
                    theorem=t["theorem_name"], environment=t["mathlib_rev"], papers=[]
                )
            refs = targets[uid].setdefault("sources", [])
            for source in sources:
                if source not in refs:
                    refs.append(source)
        ids = sorted(targets)
        batches = [ids[i : i + 4] for i in range(0, len(ids), 4)]

        def public_batch(batch):
            q = urlencode([("q", targets[i]["theorem"]) for i in batch])
            # Search is a transport optimization. Only an exact UUID, environment and name may join.
            found = (
                {}
                if len(batch) == 1
                or any(len(targets[i]["theorem"]) > 160 for i in batch)
                else {
                    x["theorem_id"]: x
                    for x in get("/theorems?env=all&view=full&limit=2&" + q)["theorems"]
                }
            )
            rows = []
            for uid in batch:
                t = observed.get(uid) or found.get(uid) or get("/theorems/" + uid)
                if not t or t.get("visibility") != "public" or t.get("deprecated_at"):
                    continue
                r = targets[uid]
                if (t["theorem_id"], t["theorem_name"], t["mathlib_rev"]) != (
                    uid,
                    r["theorem"],
                    r["environment"],
                ):
                    raise ValueError("Public theorem identity mismatch")
                if t["status"] not in {"Open", "Proved", "Disproved"}:
                    continue
                rows.append(
                    {
                        **r,
                        "id": uid,
                        "title": t.get("theorem_title") or r["theorem"],
                        "status": t["status"],
                    }
                )
            return rows

        print(
            f"Checking {len(ids)} exact targets from {len(candidates)} eligible paper records",
            flush=True,
        )
        rows = [r for batch in pool.map(public_batch, batches) for r in batch]
        print(f"Reading submissions for {len(rows)} public theorems", flush=True)
        old = {r["id"]: r for r in previous.get("rows", [])}
        refresh = (datetime.now(timezone.utc) - timedelta(hours=12)).isoformat()

        def submissions(row):
            now = stamp()
            before = old.get(row["id"], {})
            if (
                before.get("status") == row["status"]
                and (before.get("submissions_checked_at") or "") > refresh
            ):
                proofs = before["submissions"]
                checked = before["submissions_checked_at"]
            else:
                proofs = []
                offset = 0
                while True:
                    d = get(
                        "/theorems/"
                        + row["id"]
                        + "/submissions?status=ACCEPTED,SKETCH_ACCEPTED&limit=100&offset="
                        + str(offset)
                    )
                    batch = d["submissions"]
                    for s in batch:
                        if s.get("theorem_id") != row["id"]:
                            raise ValueError("Submission target mismatch")
                        if (
                            s.get("status") not in {"ACCEPTED", "SKETCH_ACCEPTED"}
                            or s.get("deprecated_at")
                            or not s.get("accepted_at")
                        ):
                            continue
                        proofs.append(
                            dict(
                                id=str(UUID(s["id"])),
                                author=s.get("username"),
                                status=s["status"],
                                accepted_at=s["accepted_at"],
                            )
                        )
                    offset += len(batch)
                    if offset >= d["total"]:
                        break
                    if not batch:
                        raise ValueError("Incomplete submission pagination")
                proofs.sort(key=lambda x: (x["accepted_at"], x["id"]), reverse=True)
                if len({s["id"] for s in proofs}) != len(proofs):
                    raise ValueError("Submission pagination overlapped")
                checked = stamp()
            row.update(submissions=proofs, submissions_checked_at=checked)
            if before.get("status") and before["status"] != row["status"]:
                row["previous_status"] = before["status"]
                row["status_changed_at"] = now
            elif "previous_status" in before:
                row["previous_status"] = before["previous_status"]
                row["status_changed_at"] = before["status_changed_at"]
            same = all(
                before.get(k) == row.get(k)
                for k in [
                    "status",
                    "title",
                    "papers",
                    "sources",
                    "missions",
                    "submissions",
                ]
            )
            row["changed_at"] = before["changed_at"] if same else now
            if before:
                row["first_seen_at"] = before.get("first_seen_at", now)
            else:
                row["first_seen_at"] = now
            return row

        rows = list(pool.map(submissions, rows))
    if not rows:
        raise ValueError("Empty proof collection")
    rows.sort(key=lambda r: r["id"])
    return dict(aether_commit=revision, checked_at=stamp(), rows=rows)


def run(args):
    origin = args.origin.rstrip("/")
    headers = {
        "User-Agent": "Xeroth-Atlas-proof-returns",
        "Authorization": "Bearer " + args.key.read_text().strip(),
    }
    try:
        with urlopen(
            Request(origin + "/internal/proof-returns", headers=headers), timeout=60
        ) as r:
            prior = json.load(r)
    except HTTPError as exc:
        if exc.code != 404:
            raise
        prior = {}
    git(
        args.repository,
        "fetch",
        "--quiet",
        "--no-write-fetch-head",
        "origin",
        "+refs/heads/main:refs/atlas/aether-main",
    )
    commit = git(args.repository, "rev-parse", "refs/atlas/aether-main")
    with tempfile.TemporaryDirectory(dir=args.scratch) as tmp:
        checkout = Path(tmp) / "aether"
        git(
            args.repository,
            "worktree",
            "add",
            "--quiet",
            "--detach",
            str(checkout),
            commit,
        )
        try:
            with urlopen(
                Request(
                    origin + "/api/v1/aether?view=theorem-sources",
                    headers={"User-Agent": headers["User-Agent"]},
                ),
                timeout=60,
            ) as res:
                citations = json.load(res)
            feed = collect(checkout, commit, prior, args.captain, citations["sources"])
        finally:
            git(args.repository, "worktree", "remove", "--force", str(checkout))
    headers["Content-Type"] = "application/json"
    headers["x-atlas-previous-check"] = prior.get("checked_at", "")
    with urlopen(
        Request(
            origin + "/internal/proof-returns",
            method="PUT",
            headers=headers,
            data=json.dumps(feed, separators=(",", ":")).encode(),
        ),
        timeout=90,
    ) as r:
        print(json.load(r), flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--captain",
        type=Path,
        help="Operating Captain directory containing published proposal locators",
    )
    p.add_argument("--repository", type=Path, required=True)
    p.add_argument("--scratch", type=Path, required=True)
    p.add_argument("--key", type=Path, required=True)
    p.add_argument("--origin", default="https://atlas.xeroth.ai")
    run(p.parse_args())
