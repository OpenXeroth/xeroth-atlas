"""Owner-local proposal preparation. The human audits and launches at Prove2Me."""

import json
import os
import re
from pathlib import Path
import sqlite3
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from .records import canonical, digest
from .formalpedia import check_uuid

BASE = "https://prove2.me/api/v1"


def request(path, token=None, data=None, method=None):
    headers = {
        "Content-Type": "application/json",
        "User-Agent": "XerothAtlas-Captain/0.1",
    }
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request(
        BASE + path,
        headers=headers,
        method=method,
        data=canonical(data) if data is not None else None,
    )
    with urlopen(req, timeout=40) as response:
        return json.load(response)


def prepare(args, call=request):
    package = json.loads(Path(args.package).read_bytes())
    claimed = package.pop("package_sha256")
    if digest(canonical(package)) != claimed:
        raise ValueError("Package changed")
    if package["captain"] == "existing":
        return {
            "state": "link existing work",
            "targets": package["related_public_targets"],
        }
    meta = json.loads(Path(args.proposal).read_bytes())
    required = {
        "name",
        "description",
        "mission_type",
        "field_ids",
        "env",
        "target_name",
        "steward",
    }
    if set(meta) != required or len(meta["name"]) > 200 or not meta["name"].strip():
        raise ValueError("Invalid proposal metadata")
    if not re.fullmatch(r"[0-9a-f]{40}", meta["env"]):
        raise ValueError("Supply the full environment revision")
    for fid in meta["field_ids"]:
        check_uuid(fid)
    if meta["mission_type"] not in {"Textbook", "ResearchPaper", "OpenProblem"}:
        raise ValueError("Unknown mission type")
    if package["captain"] == "steward" and not meta["steward"]:
        raise ValueError("Named accepting human steward required")
    intent = digest(canonical([claimed, meta]))
    payload = {
        k: meta[k] for k in ["name", "description", "mission_type", "field_ids", "env"]
    }
    payload["description"] += (
        "\n\nAtlas source " + package["backlink"] + "\nPreparation " + intent
    )
    if not args.write and not args.reconcile:
        return {
            "state": "prepared",
            "intent": intent,
            "request": payload,
            "human_handoff": package["handoff"],
        }
    root = Path(args.ledger)
    root.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(root)
    db.execute(
        "CREATE TABLE IF NOT EXISTS intents(id TEXT PRIMARY KEY,state TEXT,proposal TEXT)"
    )
    previous = db.execute(
        "SELECT state,proposal FROM intents WHERE id=?", (intent,)
    ).fetchone()
    if previous and previous[1]:
        return {"state": previous[0], "proposal_id": previous[1], "intent": intent}
    if previous and not args.reconcile:
        raise ValueError(
            "Unconfirmed outcome. Reconcile the owner's draft before another create."
        )
    if args.reconcile and not previous:
        raise ValueError("No unconfirmed create to reconcile")
    token = call("/agent/refresh", data={"api_key": os.environ["PROVE2ME_API_KEY"]})[
        "access_token"
    ]
    if args.reconcile:
        check_uuid(args.reconcile)
        data = call("/mission-proposals/" + args.reconcile, token)
        draft = data.get("proposal", data)
        if draft["name"] != meta["name"] or intent not in draft.get("description", ""):
            raise ValueError("Draft is not the recorded intent")
        pid = args.reconcile
    else:
        hits = call(
            "/theorems?"
            + urlencode(dict(q=meta["target_name"], env=meta["env"], limit=50)),
            token,
        )
        matches = [
            t
            for t in hits["theorems"]
            if t["theorem_name"] == meta["target_name"] and not t.get("deprecated_at")
        ]
        if matches:
            return {
                "state": "compare existing public target",
                "target_ids": [
                    t["theorem_id"] for t in matches if t.get("visibility") == "public"
                ],
            }
        with db:
            db.execute(
                "INSERT INTO intents VALUES(?,'unconfirmed outcome',NULL)", (intent,)
            )
        response = call("/mission-proposals", token, payload)
        draft = response.get("proposal", response)
        pid = check_uuid(draft["id"])
    with db:
        db.execute(
            "INSERT INTO intents VALUES(?,'awaiting human action',?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,proposal=excluded.proposal",
            (intent, pid),
        )
    db.close()
    return {
        "state": "awaiting human action",
        "proposal_id": pid,
        "intent": intent,
        "human_handoff": package["handoff"],
    }


def options(subs):
    items = subs.add_parser("prepare-items")
    items.add_argument("--draft", required=True)
    items.add_argument("--items", required=True)
    items.add_argument("--write", action="store_true")
    p = subs.add_parser("prepare-proposal")
    p.add_argument("--package", required=True)
    p.add_argument("--proposal", required=True)
    p.add_argument("--ledger", default=".atlas/private/outbound.sqlite")
    p.add_argument(
        "--write",
        action="store_true",
        help="Create one private proposal in the captain's authorized account",
    )
    p.add_argument(
        "--reconcile",
        help="The owner-scoped draft UUID to verify after an uncertain create",
    )


def populate(args, call=request):
    """Prepare owner-scoped proposal items. Never confirm, launch or release a mission."""
    plan = json.loads(Path(args.items).read_bytes())
    if (
        set(plan) != {"items", "goal", "milestones"}
        or not 1 <= len(plan["items"]) <= 100
    ):
        raise ValueError("Invalid proposal items")
    names = []
    for item in plan["items"]:
        kind = item.get("kind")
        if kind == "reference":
            if set(item) != {"kind", "theorem_id"}:
                raise ValueError("Unexpected reference fields")
            names.append(check_uuid(item["theorem_id"]))
        else:
            required = {
                "kind",
                "theorem_name",
                "theorem_title",
                "formal_statement",
                "natural_language_statement",
                "preamble",
                "source",
                "tags",
            }
            if (
                kind not in {"theorem", "definition"}
                or not required <= set(item)
                or set(item) - required - {"readback", "readback_model"}
            ):
                raise ValueError("Invalid theorem or definition")
            if ("readback" in item) != ("readback_model" in item):
                raise ValueError(
                    "Supply the recorded independent auditor with the read-back"
                )
            names.append(item["theorem_name"])
    if len(set(names)) != len(names) or plan["goal"] not in names:
        raise ValueError("Ambiguous goal or item order")
    for m in plan["milestones"]:
        if (
            set(m) != {"item", "milestone_title", "milestone_description"}
            or m["item"] not in names
            or m["item"] == plan["goal"]
        ):
            raise ValueError("Invalid milestone")
    pid = check_uuid(args.draft)
    if not args.write:
        return {
            "state": "prepared",
            "proposal_id": pid,
            "order": names,
            "goal": plan["goal"],
        }
    token = call("/agent/refresh", data={"api_key": os.environ["PROVE2ME_API_KEY"]})[
        "access_token"
    ]
    path = "/mission-proposals/" + pid
    draft = call(path, token)
    if draft["status"] not in {"Draft", "Changes requested"}:
        raise ValueError("Proposal is no longer editable")
    available = {
        i.get("theorem_id") if i["kind"] == "reference" else i.get("theorem_name"): i
        for i in draft["items"]
    }
    if set(available) - set(names):
        raise ValueError("Reconcile the owner's existing draft items before reordering")
    ids = {}
    for name, item in zip(names, plan["items"]):
        old = available.get(name)
        if old and all(old.get(k) == v for k, v in item.items()):
            result = old
        else:
            result = call(path + "/items", token, item)
        ids[name] = check_uuid(result.get("item", result)["id"])
    ordering = {
        "main_item_id": ids[plan["goal"]],
        "item_order": [ids[n] for n in names],
    }
    if ordering["main_item_id"] != draft.get("main_item_id") or ordering[
        "item_order"
    ] != draft.get("item_order"):
        call(path, token, ordering, method="PATCH")
    for milestone in plan["milestones"]:
        call(
            path + "/milestones",
            token,
            {
                "item_id": ids[milestone["item"]],
                **{
                    k: milestone[k]
                    for k in ["milestone_title", "milestone_description"]
                },
            },
        )
    return {
        "state": "awaiting human action",
        "proposal_id": pid,
        "item_order": ordering["item_order"],
    }
