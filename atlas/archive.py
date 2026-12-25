"""Recoverable publication. A SQLite commit accepts a change; the outbox advances the archive."""

import fcntl
import gzip
import io
import os
from pathlib import Path
import re
import sqlite3
import tempfile
from urllib.parse import quote
from contextlib import contextmanager
from .anonymous_declaration import anonymous_declaration
from .proof_prerequisites import verify_prerequisite_replays, verify_proof_reviews
from .maintainer_review import verify_maintainer_review
from .merged_document import verify_document
from .random_audit import verify_audit, verify_archived_audit
from .blind_contributor import verify_blind_reading
from .reading_review import verify_reading_service
from .formal_statement import verify_statement
from .calculator_trial import verify_calculator
from .milestone_dependencies import verify_prerequisites
from .proof_plan import verify_plan, verify_lemma, verify_plan_completion, outstanding_plans
from .proof_port import remember_original, verify_port
from .target_disproof import verify_disproof
from .scientific_challenge import verify_challenge
from .author_response import verify_response
from .metadata_correction import verify_metadata
from .referee_service import verify_referee_service
from .independent_replication import verify_replication
from .measurement import verify_measurement
from .scientific_correction import verify_correction
from .error_report import verify_error_report
from .prior_work import verify_search
from .explanation import verify_explanation
from .printed_number import verify_reproduction
from .experiment import verify_experiment
from .source_claims import verify_reading
from .gaps import verify_gap, verify_resolution
from .worked import verify_worked, verify_prior
from .records import (
    ROOT,
    HEX,
    bundle,
    canonical,
    check,
    digest,
    parse,
    validate,
    verify_artifact,
)


class Local:
    def __init__(self, root):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def path(self, key):
        if (
            not re.fullmatch(r"[a-zA-Z0-9%_./-]+", key)
            or ".." in key
            or key.startswith("/")
        ):
            raise ValueError("Invalid archive key")
        return self.root / key

    def get(self, key):
        return self.path(key).read_bytes()

    def put(self, key, data, previous=None):
        p = self.path(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        with (self.root / ".lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            existing = p.read_bytes() if p.exists() else None
            if existing == data:
                return
            if existing != previous:
                raise ValueError("Archive write conflict: " + key)
            with tempfile.NamedTemporaryFile(dir=p.parent, delete=False) as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            os.replace(f.name, p)


class R2:
    def __init__(self, bucket, endpoint):
        import boto3

        self.bucket = bucket
        self.client = boto3.client("s3", endpoint_url=endpoint, region_name="auto")

    def read(self, key):
        from botocore.exceptions import ClientError

        try:
            return self.client.get_object(Bucket=self.bucket, Key=key)
        except ClientError as exc:
            if exc.response["Error"]["Code"] in {"NoSuchKey", "404"}:
                raise FileNotFoundError(key) from exc
            raise

    def get(self, key):
        return self.read(key)["Body"].read()

    def put(self, key, data, previous=None):
        try:
            item = self.read(key)
            old = item["Body"].read()
            if old == data:
                return
            if old != previous:
                raise ValueError("Archive conflict: " + key)
            guard = {"IfMatch": item["ETag"]}
        except FileNotFoundError:
            if previous is not None:
                raise ValueError("Missing predecessor")
            guard = {"IfNoneMatch": "*"}
        self.client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            CacheControl="no-cache"
            if previous is not None or key.startswith("channels/")
            else "public,max-age=31536000,immutable",
            **guard,
        )
        if digest(self.get(key)) != digest(data):
            raise ValueError("R2 read-back mismatch")


def database(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=30)
    db.row_factory = sqlite3.Row
    db.executescript((ROOT / "migrations/public.sql").read_text())
    return db


def objectkey(h):
    if not HEX.fullmatch(h):
        raise ValueError("Invalid object digest")
    return f"objects/sha256/{h[:2]}/{h}"


def releasekey(pid):
    if not HEX.fullmatch(pid):
        raise ValueError("Invalid release id")
    return f"releases/{pid}/manifest.json"


@contextmanager
def transaction(db):
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
        db.commit()
    except BaseException:
        db.rollback()
        raise


def apply(db, event, records):
    pid = digest(canonical(event))
    if db.execute("SELECT 1 FROM publications WHERE id=?", (pid,)).fetchone():
        return pid
    parent = db.execute(
        "SELECT id FROM publications ORDER BY seq DESC LIMIT 1"
    ).fetchone()
    if event["parent"] != (parent[0] if parent else None):
        raise ValueError("Publication checkpoint conflict")
    seq = db.execute(
        "INSERT INTO publications(id,payload) VALUES(?,?)",
        (pid, canonical(event).decode()),
    ).lastrowid
    for row, r in zip(event["changes"], records, strict=True):
        validate(r)
        check("status", row["status"])
        id, rev = r["id"], r["revision"]
        old = db.execute("SELECT revision FROM heads WHERE id=?", (id,)).fetchone()
        if row["base"] != (old[0] if old else None):
            raise ValueError("Reviewed base revision conflict")
        if old and not any(
            t["id"] == id and t["revision"] == old[0]
            for t in r["content"]["supersedes"]
        ):
            raise ValueError("Replacement requires a reasoned supersession")
        db.execute(
            "INSERT INTO revisions VALUES(?,?,?,?,?,?,?)",
            (
                id,
                rev,
                r["kind"],
                r["content"]["title"],
                canonical(r).decode(),
                canonical(row["status"]).decode(),
                seq,
            ),
        )
        db.execute(
            "INSERT INTO heads VALUES(?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision",
            (id, rev),
        )
        for e in r["content"]["relations"]:
            db.execute(
                "INSERT INTO relations VALUES(?,?,?,?,?,?)",
                (id, rev, e["type"], e["id"], e["revision"], e["role"]),
            )
        for alias in r["content"].get("legacy_aliases", []):
            if not alias.startswith("/") or alias.startswith("//") or "?" in alias:
                raise ValueError("Invalid public alias")
            if any(
                v[0] != id
                for v in db.execute("SELECT id FROM aliases WHERE path=?", (alias,))
            ):
                raise ValueError("Alias collision")
            db.execute("INSERT OR IGNORE INTO aliases VALUES(?,?)", (alias, id))
    for obs in event["observations"]:
        check("observation", obs)
        db.execute(
            "INSERT INTO observations VALUES(?,?,?,?)",
            (
                seq,
                obs["target"]["id"],
                obs["target"]["revision"],
                canonical(obs).decode(),
            ),
        )
    return pid


def publish(db, store, path, software):
    body, changes = bundle(path)
    request = digest(canonical(body))
    for _, r in changes:
        for a in r["content"]["artifacts"]:
            store.put(
                objectkey(a["sha256"]),
                (Path(path) / "objects" / a["sha256"]).read_bytes(),
            )
        store.put(
            f"records/{quote(r['id'], safe='')}/{r['revision']}.json", canonical(r)
        )
    with transaction(db):
        prior = db.execute(
            "SELECT id FROM publications WHERE json_extract(payload,'$.request')=?",
            (request,),
        ).fetchone()
        if prior:
            pid = prior[0]
        else:
            parent = db.execute(
                "SELECT id FROM publications ORDER BY seq DESC LIMIT 1"
            ).fetchone()
            event = {
                "schema_version": "1.0",
                "parent": parent[0] if parent else None,
                "software_commit": software,
                "request": request,
                "changes": [
                    {**row, "id": r["id"], "envelope_sha256": digest(canonical(r))}
                    for row, r in changes
                ],
                "observations": body["observations"],
            }
            pid = apply(db, event, [r for _, r in changes])
    flush(db, store)
    return pid


def flush(db, store):
    with transaction(db):
        for row in db.execute(
            "SELECT * FROM publications WHERE archived=0 ORDER BY seq"
        ):
            event = parse(row["payload"])
            rows = [
                parse(
                    db.execute(
                        "SELECT body FROM revisions WHERE id=? AND revision=?",
                        (r["id"], r["record"]),
                    ).fetchone()[0]
                )
                for r in event["changes"]
            ]
            pid = row["id"]
            data = gzip.compress(b"".join(canonical(r) + b"\n" for r in rows), mtime=0)
            key = f"releases/{pid}/records-00000.jsonl.gz"
            store.put(key, data)
            manifest = {
                "release_id": pid,
                "through_publication": row["seq"],
                "event": event,
                "chunks": [{"path": key, "bytes": len(data), "sha256": digest(data)}],
                "datasets_included": False,
                "licences": {r["revision"]: r["content"]["licensing"] for r in rows},
            }
            m = canonical(manifest)
            store.put(releasekey(pid), m)
            try:
                prev = store.get("channels/stable.json")
                current = parse(prev)
            except FileNotFoundError:
                prev = current = None
            pointer = canonical(
                {"release": pid, "sha256": digest(m), "sequence": row["seq"]}
            )
            if (
                prev != pointer
                and (current["release"] if current else None) != event["parent"]
            ):
                raise ValueError("Stable pointer belongs to another history")
            store.put("channels/stable.json", pointer, prev)
            db.execute("UPDATE publications SET archived=1 WHERE seq=?", (row["seq"],))


def verify_proof_opening(opening, milestones):
    checks = opening["checks"]
    fixed = {m["id"]: m for m in milestones}
    if digest(canonical(checks)) != opening["sha256"] or not checks:
        raise ValueError("Mission theorem preflight fingerprint differs")
    observed = set()
    for check in checks:
        reading = check.get("blind_readback")
        if reading and (reading["protocol"] != "atlas.blind-arithmetic-readback/1"
                        or reading["instructions_sha256"] != "7ef062044a8b9a949ee2ddf42226f0f8a4299103a0a6ecf8d194b6cdf30c24aa"
                        or digest(reading["declaration"].encode()) != reading["declaration_sha256"]
                        or (reading["status"] == "read" and set(reading["report"]) !=
                            {"reading", "assumptions", "conclusion", "limits"})):
            raise ValueError("Blinded declaration or reading differs from its receipt")
        milestone = fixed[check["milestone"]]
        theorem = milestone.get("formal_challenge")
        if reading:
            if theorem:
                source = theorem["source"]
            else:
                sources = (ROOT / "examples").glob("*-replay/Challenge.lean")
                source = next((p.read_text() for p in sources if digest(p.read_bytes()) == check["challenge_sha256"]), None)
            if anonymous_declaration(source, check["theorem"]) != reading["declaration"]:
                raise ValueError("The blind reading differs from the original checked Lean declaration")
        if (check["status"] != "closure_unestablished" or milestone["id"] in observed
                or (theorem and (theorem["sha256"] != check["challenge_sha256"]
                    or theorem["theorem"] != check["theorem"]
                    or theorem["toolchain_image"] != check["toolchain_image"]
                    or digest(theorem["source"].encode()) != theorem["sha256"]))
                or (not theorem and
                    "https://atlas.xeroth.ai/checks/lean/challenges/"+check["challenge_sha256"]
                    not in milestone["task"]+"\n"+milestone["done_when"])):
            raise ValueError("Mission opening differs from its proposed target")
        if "worked_conclusion" in check and ("worked_instance" not in check or not theorem or "worked_values" not in theorem):
            raise ValueError("A conclusion check requires the original submitted values and verified assumptions")
        if "worked_instance" in check:
            verify_worked(check,milestone)
        observed.add(milestone["id"])
    if any(milestone.get("formal_challenge") and milestone["id"] not in observed for milestone in fixed.values()):
        raise ValueError("Missing fixed target preflight")


def sound_pair(pair):
    """Two reports on one text from two chats. Before chats had numbers, Claude and Codex with different models."""
    if len(pair) != 2 or pair[0]["packet_sha256"] != pair[1]["packet_sha256"]:
        return False
    return pair[0].get("session") != pair[1].get("session") or (
        [r["assistant"] for r in pair] == ["Claude", "Codex"]
        and pair[0]["model"] != pair[1]["model"]
    )


def restore(store, path, release=None):
    dest = Path(path)
    if dest.exists():
        raise ValueError("Restore requires a fresh database path")
    pointer = parse(store.get("channels/stable.json")) if release is None else None
    pid = release or pointer["release"]
    chain = []
    seen = set()
    while pid:
        if pid in seen:
            raise ValueError("Release cycle")
        seen.add(pid)
        data = store.get(releasekey(pid))
        if pointer and not chain and digest(data) != pointer["sha256"]:
            raise ValueError("Stable manifest hash mismatch")
        m = parse(data)
        if m["release_id"] != pid or digest(canonical(m["event"])) != pid:
            raise ValueError("Invalid publication identity")
        chain.append(m)
        pid = m["event"]["parent"]
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        stage = Path(tmp) / "restored.sqlite"
        db = database(stage)
        with transaction(db):
            for m in reversed(chain):
                records = []
                for chunk in m["chunks"]:
                    if (
                        chunk["path"]
                        != f"releases/{m['release_id']}/records-00000.jsonl.gz"
                    ):
                        raise ValueError("Invalid chunk path")
                    data = store.get(chunk["path"])
                    if len(data) != chunk["bytes"] or digest(data) != chunk["sha256"]:
                        raise ValueError("Changed archive chunk")
                    with gzip.GzipFile(fileobj=io.BytesIO(data)) as lines:
                        for line in lines:
                            records.append(parse(line))
                for row, r in zip(m["event"]["changes"], records, strict=True):
                    if (
                        row["envelope_sha256"] != digest(canonical(r))
                        or row["record"] != r["revision"]
                        or row["id"] != r["id"]
                    ):
                        raise ValueError("Changed record")
                    for a in r["content"]["artifacts"]:
                        verify_artifact(a, store.get(objectkey(a["sha256"])))
                acceptances = m.get("acceptances", [])
                if [a["contribution"] for a in acceptances] != m["event"].get("certificate_contributions", []):
                    raise ValueError("Certificate entries differ from publication")
                evidence = m["event"].get("uncertified_review")
                reviewed = None
                if evidence is not None:
                    reviewed = evidence["result"]
                    panels = [r["content"] for r in records if r["kind"]=="review_decision"
                              and {"id":r["id"], "revision":r["revision"]}==evidence["decision"]]
                    panel = panels[0].get("referee_round", {}) if len(panels)==1 else {}
                    pair = panel.get("assistant_pair", [])
                    if (acceptances or {"contribution","publication","schema"} & evidence.keys()
                            or not panel or panels[0]["target"]!=reviewed
                            or len(set(panel.get("commitments", [])))!=2
                            or not sound_pair(pair)
                            or not any(r["kind"] in ("question","investigation") and {"id":r["id"],"revision":r["revision"]}==reviewed
                                       for r in records)):
                        raise ValueError("Uncertified review does not match the paired decision")
                for r in records:
                    panel = r["content"].get("referee_round", {})
                    founding = panel.get("founding_review")
                    if founding:
                        if (acceptances or r["kind"]!="review_decision" or reviewed!=r["content"]["target"] or not any(founding.values())
                                or len(panel.get("assistant_pair", []))!=2 or r["content"]["basis"]!="self"
                                or (founding["owner_ruling"] and not panel.get("senior_commitment"))):
                            raise ValueError("Invalid founding review or entitlement")
                    elif any(method["basis"]=="self" for method in panel.get("review_methods", [])):
                        raise ValueError("Undisclosed self-review")
                services = ("claim_check","replication","calculator","proof_port","author_response","metadata_correction","target_disproof","formal_statement","printed_number","prior_work","explanation","error_report","scientific_correction","measurement","reading_review","error_review","senior_review","mission_review","calculation_review","blind_contributor_reading","random_audit","merged_document","maintainer_review","completed_proof_plan")
                for reproduction in (r for r in records if any(k in r["content"] for k in services)):
                    audit = reproduction["content"].get("random_audit", {})
                    if "decision" in audit:
                        if acceptances or len(records)!=1 or set(services).intersection(reproduction["content"])!={"random_audit"}:
                            raise ValueError("Archived audits must be standalone and uncertified")
                        verify_archived_audit(db, reproduction, store)
                        continue
                    if "completed_proof_plan" in reproduction["content"] and evidence is not None:
                        verify_plan_completion(db, reproduction, None, m, records, store)
                        continue
                    pin = {"id":reproduction["id"],"revision":reproduction["revision"]}
                    if sum(parse(store.get(entry["path"])).get("result")==pin for entry in acceptances) + int(pin==reviewed) != 1:
                        raise ValueError("This contribution needs one distinct entitlement")
                for item in records:
                    if "claim_check" in item["content"]:
                        from .claim_check import verify_claim_check
                        verify_claim_check(db, item, records)
                for result in (r for r in records if any(k in r["content"] for k in ("source_claim","reading_gap"))):
                    content = result["content"]
                    kinds = [k for k in ("source_claim","reading_gap") if k in content]
                    if len(kinds) != 1:
                        raise ValueError("A paper reading must have one distinct contribution")
                    kind = kinds[0]
                    pin = {"id": result["id"], "revision": result["revision"]}
                    decisions = [r for r in records if r["kind"] == "review_decision" and r["content"]["target"] == pin]
                    receipt = content[kind]["receipt_sha256"]
                    attachments = [a for a in content["artifacts"] if a["sha256"] == receipt and a["purpose"] == "checker_receipt"]
                    if len(decisions) != 1 or len(attachments) != 1:
                        raise ValueError("Paper reading lacks its unique decision or versioned passage")
                    count = sum(parse(store.get(a["path"])).get("result") == pin for a in acceptances)
                    verify_reading(db, kind, result, decisions[0], parse(store.get(objectkey(receipt))), count, certified=pin!=reviewed)
                for question in (r for r in records if r["content"].get("mission", {}).get("proof_plan")):
                    approval = [r for r in records if r["kind"]=="review_decision" and r["content"]["target"]=={"id":question["id"], "revision":question["revision"]}]
                    if len(approval) != 1 or any(parse(store.get(a["path"]))["result"]=={"id":question["id"], "revision":question["revision"]} for a in acceptances):
                        raise ValueError("A prospective plan requires its own approval and no planner award at registration")
                    round_ = approval[0]["content"]["referee_round"]
                    verify_proof_opening(round_["proof_opening"], question["content"]["mission"]["milestones"])
                    verify_plan(db, question, round_)
                for investigation in (r for r in records if r["kind"] == "investigation" and "milestone" in r["content"]):
                    verify_prerequisites(db, investigation["content"])
                for investigation in (r for r in records if "gap_resolution" in r["content"]):
                    pin={"id":investigation["id"],"revision":investigation["revision"]}
                    matches=[r for r in records if r["kind"]=="review_decision" and r["content"]["target"]==pin]
                    if len(matches)!=1:
                        raise ValueError("Gap resolution has no unique decision")
                    verify_resolution(db,investigation,matches[0])
                for investigation in (r for r in records if "gap" in r["content"]):
                    pin={"id":investigation["id"],"revision":investigation["revision"]}
                    matches=[r for r in records if r["kind"]=="review_decision" and r["content"]["target"]==pin]
                    if len(matches)!=1:
                        raise ValueError("Gap has no unique sealed decision")
                    count=sum(parse(store.get(a["path"])).get("result")==pin for a in acceptances)
                    verify_gap(db,investigation,matches[0],count,certified=pin!=reviewed)
                bound_reviews = set()
                for investigation in (r for r in records if "proof_review_version" in r["content"]):
                    target = {"id": investigation["id"], "revision": investigation["revision"]}
                    matches = [r for r in records if r["kind"] == "review_decision" and r["content"]["target"] == target]
                    if len(matches) != 1:
                        raise ValueError("A checked proof must have one accepting decision")
                    verify_proof_reviews(investigation["content"], matches[0]["content"]["referee_round"])
                    bound_reviews.add(matches[0]["revision"])
                for record in records:
                    content = record["content"]
                    review = content.get("referee_round", {})
                    replay = review.get("kernel_replay", {})
                    if "proof_reviews" in review and record["revision"] not in bound_reviews:
                        raise ValueError("Assessment receipt belongs to a different proof")
                    if replay.get("prerequisite_replays"):
                        prerequisite_result = next(r for r in records if r["id"] == content["target"]["id"]
                                        and r["revision"] == content["target"]["revision"])
                        verify_prerequisite_replays(db, prerequisite_result, replay)
                    status = review.get("proof_award_status")
                    if status is None:
                        continue
                    result = next((r for r in records if r["id"] == content["target"]["id"]
                                   and r["revision"] == content["target"]["revision"]), None)
                    awards = [item for item in acceptances if parse(store.get(item["path"])).get("result") == content["target"]]
                    qualified = status == "qualified_before_opening"
                    certified = content["target"] != reviewed
                    if result is None or len(awards) != int(qualified and certified):
                        raise ValueError("Proof decision has the wrong number of certificate records")
                    task = (result or {}).get("content", {}).get("milestone", {}).get("pack", {}).get("body", {})
                    if qualified and review.get("plan_settlement_version") == 1:
                        credited = [r["content"]["completed_proof_plan"]["plan"] for r in records
                                    if r["content"].get("completed_proof_plan", {}).get("root") == content["target"]]
                        pins = {(c["id"], c["revision"]) for c in credited}
                        if len(pins) != len(credited) or pins != outstanding_plans(db, task):
                            raise ValueError("The proof release must settle all eligible earlier plans exactly once")
                    elif certified and qualified and task.get("approved_plan") and task.get("plan_root") == task.get("milestone"):
                        planners = [r for r in records if r["content"].get("completed_proof_plan", {}).get("root") == content["target"]]
                        if len(planners) != 1:
                            raise ValueError("A completed approved plan requires the original planner's award")
                    if qualified:
                        verify_prior(db,review["prior_proof_qualification"],result["content"],review["kernel_replay"])
                    checks = review["kernel_replay"]["checks"]
                    files = sorted(a["sha256"] for a in result["content"]["artifacts"] if a["purpose"] == "proof")
                    if not files or files != sorted(check["solution_sha256"] for check in checks):
                        raise ValueError("Unrewarded proof attachments differ from replay")
                    closed = False
                    for check in checks:
                        sweep = check.get("automation", {})
                        if sweep.get("status") == "closed":
                            if (sweep.get("method") != "atlas.standard-automation/1" or
                                    digest(sweep["source"].encode()) != sweep["solution_sha256"]):
                                raise ValueError("Automatic proof source differs from its replay")
                            closed = True
                    expected = "closed_by_standard_automation" if closed else "awaiting_statement_qualification"
                    if qualified and not closed:
                        expected = "qualified_before_opening"
                    if status != expected:
                        raise ValueError("Proof award status differs from the automation evidence")
                reports = [] if evidence is None else [evidence]
                for item in acceptances:
                    fingerprint = item["sha256"]
                    if not HEX.fullmatch(fingerprint) or item["path"] != f"certificates/sha256/{fingerprint}.json":
                        raise ValueError("Invalid acceptance manifest path")
                    raw = store.get(item["path"])
                    acceptance = parse(raw)
                    if (digest(raw) != fingerprint or canonical(acceptance) != raw
                            or not HEX.fullmatch(item["contribution"])
                            or acceptance["contribution"] != item["contribution"]
                            or acceptance["publication"] != m["release_id"]):
                        raise ValueError("Acceptance manifest differs from release")
                    reports.append(acceptance)
                for acceptance in reports:
                    by_pin = {(r["id"], r["revision"]): r["content"] for r in records}
                    result = by_pin[tuple(acceptance["result"][k] for k in ("id", "revision"))]
                    services = [k for k in ("reading_review","error_review","senior_review","mission_review","calculation_review","blind_contributor_reading","random_audit","merged_document","maintainer_review","completed_proof_plan") if k in result]
                    # Every referee verifier matches the whole manifest against its own task pack.
                    if acceptance is evidence and services:
                        raise ValueError("An uncertified review cannot issue service credit")
                    if services or (acceptance is not evidence and acceptance["schema"] != "atlas.acceptance/1"):
                        if len(services) != 1:
                            raise ValueError("A service receipt requires exactly one referee service")
                        service = next(r for r in records if r["id"] == acceptance["result"]["id"] and r["revision"] == acceptance["result"]["revision"])
                        if service["kind"] != "investigation":
                            raise ValueError("Missing the referee service record")
                        verify = verify_reading_service if services[0] == "reading_review" else verify_referee_service
                        if services[0]=="completed_proof_plan":
                            verify_plan_completion(db, service, acceptance, m, records, store)
                            continue
                        if services[0]=="maintainer_review":
                            verify_maintainer_review(db,service,acceptance,m["release_id"])
                            continue
                        if services[0]=="merged_document":
                            verify_document(db,service,acceptance,m["release_id"],store)
                            continue
                        if services[0]=="random_audit":
                            verify_audit(db,service,acceptance,m["release_id"],store)
                            continue
                        if services[0]=="blind_contributor_reading":
                            verify=verify_blind_reading
                        verify(db,service,acceptance,m["release_id"])
                        continue
                    decision = by_pin[tuple(acceptance["decision"][k] for k in ("id", "revision"))]
                    round_ = decision["referee_round"]
                    proofs = [{"sha256": a["sha256"], "bytes": a["bytes"]} for a in result["artifacts"] if a["purpose"] == "proof"]
                    opening = round_.get("proof_opening")
                    if acceptance is not evidence and round_.get("proof_award_status") == "qualified_before_opening":
                        remember_original(db,acceptance["result"],acceptance)
                    verify_lemma(db, result.get("milestone", {}), round_, acceptance)
                    if ("calculator" in result) != ("calculator_sha256" in acceptance) or ("calculator" in result) != ("calculator_trial" in round_) or ("calculator" in result) != ("calculator_trial" in acceptance):
                        raise ValueError("Calculator submission, acceptance and hidden tests must agree")
                    if "calculator" in result:
                        verify_calculator(db,result,round_,acceptance)
                    if ("proof_port" in result) != ("proof_port_sha256" in acceptance):
                        raise ValueError("Proof port requires its own acceptance")
                    if "proof_port" in result:
                        verify_port(db,result,round_,acceptance)
                    if ("formal_statement" in result) != ("formal_statement_sha256" in acceptance):
                        raise ValueError("Statement entitlement differs from its scientific record")
                    if ("scientific_challenge" in result) != ("scientific_challenge_sha256" in acceptance) or ("scientific_challenge" in result) != ("challenge_reviews" in round_):
                        raise ValueError("Challenge is missing its entitlement or review")
                    if "scientific_challenge" in result:
                        verify_challenge(db,result,round_,acceptance,store)
                    if ("author_response" in result) != ("author_response_sha256" in acceptance) or ("author_response" in result) != ("response_reviews" in round_):
                        raise ValueError("Exchange, entitlement and referees must agree")
                    if "author_response" in result:
                        verify_response(db, result, round_, acceptance)
                    if ("metadata_correction" in result) != ("metadata_correction_sha256" in acceptance) or ("metadata_correction" in result)!=("metadata_reviews" in round_):
                        raise ValueError("Metadata correction is missing its review or entitlement")
                    if "metadata_correction" in result:
                        verify_metadata(db,result,round_,acceptance)
                    if ("target_disproof" in result) != ("disproof_sha256" in acceptance):
                        raise ValueError("Disproof entitlement differs from the published result")
                    if "target_disproof" in result:
                        verify_disproof(db,result,round_,acceptance)
                    if "formal_statement" in result:
                        verify_statement(db, result, round_, acceptance)
                    if opening is not None:
                        formal = result.get("formal_statement") or result.get("target_disproof")
                        milestones = [formal["target"]] if formal else result["mission"]["milestones"]
                        verify_proof_opening(opening, milestones)
                        if "mission" in result and any(c.get("worked_conclusion", {}).get("status") == "refuted_at_input" for c in opening["checks"]):
                            raise ValueError("A refuted target cannot open for proof")
                    calculation = round_.get("calculation_replay")
                    proposal_pack = result.get("mission", {}).get("proposal_pack_sha256")
                    if proposal_pack is not None or "proposal_pack_sha256" in acceptance:
                        anchors = [e for e in result["relations"] if e["type"] == "explores" and e["role"] == "record the mission starts from"]
                        if len(anchors) != 1:
                            raise ValueError("Mission proposal has no unique source revision")
                        template = parse((ROOT/"schemas"/"mission-proposal-pack-v1.json").read_bytes())
                        target = {k:anchors[0][k] for k in ("id","revision")}
                        if proposal_pack != digest(canonical({**template,"target":target})) or acceptance.get("proposal_pack_sha256") != proposal_pack:
                            raise ValueError("Mission proposal pack differs from its original source or entitlement")
                    if ("replication" in result) != ("replication_sha256" in acceptance) or ("replication" in result) != ("replication_reviews" in round_):
                        raise ValueError("Replication evidence differs from the acceptance")
                    if "replication" in result:
                        verify_replication(db, result, round_, acceptance)
                    if ("measurement" in result) != ("measurement_sha256" in acceptance) or ("measurement" in result) != ("measurement_reviews" in round_):
                        raise ValueError("Measurement lacks acceptance and sealed comparisons")
                    if "measurement" in result:
                        verify_measurement(db, result, round_, acceptance, records)
                    if ("scientific_correction" in result) != ("correction_sha256" in acceptance) or ("scientific_correction" in result) != ("correction_reviews" in round_):
                        raise ValueError("Correction is missing its acceptance or fidelity reports")
                    if "scientific_correction" in result:
                        verify_correction(db, result, round_, acceptance)
                    if bool("error_report" in result) != bool("error_report_sha256" in acceptance) or bool("error_report" in result) != bool("error_reviews" in round_):
                        raise ValueError("Error report is missing its acceptance or reviewed evidence")
                    if "error_report" in result:
                        verify_error_report(db, result, round_, acceptance, records, store)
                        db.execute("CREATE TEMP TABLE IF NOT EXISTS confirmed_report_revisions(id TEXT,revision TEXT,PRIMARY KEY(id,revision))")
                        db.execute("INSERT INTO confirmed_report_revisions VALUES(?,?)",(acceptance["result"]["id"],acceptance["result"]["revision"]))
                    if ("prior_work" in result)!=("prior_work_sha256" in acceptance):
                        raise ValueError("Prior-work evidence and manifest differ")
                    if "prior_work" in result:
                        verify_search(db,result,round_,acceptance)
                    if "explanation" in result:
                        verify_explanation(db, result, round_, acceptance, records)
                    if "experiment" in result or (calculation and "experiment" in calculation) or result.get("milestone",{}).get("pack",{}).get("body",{}).get("task_type") == 17 and not result.get("gap"):
                        verify_experiment(result, round_, calculation)
                    if "printed_number" in result:
                        if calculation is None:
                            raise ValueError("Missing printed-number run")
                        expected = round_["commitments"] + ([round_["senior_commitment"]] if round_.get("senior_commitment") else [])
                        if [r["commitment"] for r in round_.get("calculation_reviews",[])] != expected:
                            raise ValueError("Missing independent code comparisons")
                        verify_reproduction(db, result, calculation)
                    if calculation is not None:
                        files = sorted(a["sha256"] for a in result["artifacts"] if a["purpose"] == "calculation")
                        target = calculation["target"]
                        if (not files or [row["file"] for row in calculation["checks"]] != files
                                or calculation["revision"] != round_["revision"]
                                or calculation.get("milestone") != result.get("milestone",{}).get("id")
                                or ("comparison" in calculation) != ("printed_number" in result)
                                or not any(edge["id"] == target["id"] and edge["revision"] == target["revision"]
                                           and edge["type"] in ("explores", "answers") for edge in result["relations"])
                                or any(row["status"] != "succeeded" or row["exit"] != 0 for row in calculation["checks"])):
                            raise ValueError("Calculation replay disagrees with the accepted milestone")
                    if (acceptance["claim_sha256"] != digest(result["body"].encode())
                            or decision["target"] != acceptance["result"]
                            or acceptance["accepted_at"] != decision["created_at"]
                            or acceptance["verdict"] != round_["verdict"] or round_["verdict"] != "accept"
                            or acceptance["referee_commitments"] != round_["commitments"]
                            or acceptance["senior_commitment"] != round_.get("senior_commitment")
                            or acceptance["supersedes"] != result["supersedes"] or acceptance["sources"] != result["sources"]
                            or acceptance.get("reading_gap_sha256") != round_.get("reading_gap_sha256")
                            or acceptance.get("source_claim_sha256") != round_.get("source_claim_sha256")
                            or acceptance.get("source_passage_sha256") != round_.get("source_passage_sha256")
                            or ("source_passage_sha256" in acceptance and not any(a["purpose"]=="checker_receipt" and
                                a["sha256"]==acceptance["source_passage_sha256"] for a in result["artifacts"]))
                            or acceptance.get("numerical_receipt") != round_.get("numerical_receipt")
                            or ("numerical_receipt" in acceptance and not any(a["purpose"]=="checker_receipt" and
                                a["sha256"]==acceptance["numerical_receipt"] for a in result["artifacts"]))
                            or acceptance.get("gap_resolution") != round_.get("gap_resolution")
                            or acceptance.get("gap_return") != round_.get("gap_return")
                            or acceptance.get("prior_proof_qualification") != round_.get("prior_proof_qualification")
                            or acceptance.get("proof_opening") != opening
                            or acceptance.get("calculation_replay") != calculation
                            or acceptance.get("proof_reviews") != round_.get("proof_reviews")
                            or acceptance.get("kernel_replay") != round_.get("kernel_replay")
                            or acceptance["formal_environment"] != result.get("formal", {}).get("environment")
                            or acceptance["prior_work_sources"] != result.get("opportunity", {}).get("prior_work_search", {}).get("sources", [])
                            or acceptance["proofs"] != proofs):
                        raise ValueError("Acceptance manifest disagrees with scientific record")
                apply(db, m["event"], records)
            db.execute("UPDATE publications SET archived=1")
        db.close()
        os.link(stage, dest)
    return chain[0]["release_id"]
