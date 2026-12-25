"""Restore the published research collections and theorem observations from public objects."""

from concurrent.futures import ThreadPoolExecutor
from collections import Counter
import gzip
import json

from .archive import HEX, digest


PREFIX = "collections/aether/"
HEAD = PREFIX + "current.json"
FEED = "feeds/aether-proofs.json"


def restore(upstream, disk):
    def replace(key, data):
        previous = disk.get(key) if disk.path(key).exists() else None
        disk.put(key, data, previous)

    def read_object(identifier):
        if not isinstance(identifier, str) or not HEX.fullmatch(identifier):
            raise ValueError("Invalid collection object identifier")
        key = PREFIX + identifier + ".gz"
        try:
            data = disk.get(key)
        except FileNotFoundError:
            data = upstream.get(key)
        if digest(data) != identifier:
            raise ValueError("Research archive digest mismatch for " + identifier)
        if not disk.path(key).exists():
            disk.put(key, data)
        return json.loads(gzip.decompress(data))

    pointer = upstream.get(HEAD)
    head = json.loads(pointer)
    snapshot = head["snapshot"]
    seen = set()
    verified = set()
    stats = {}
    with ThreadPoolExecutor(max_workers=12) as pool:
        while snapshot:
            if snapshot in seen:
                raise ValueError("Cyclic collection history")
            seen.add(snapshot)
            manifest = read_object(snapshot)
            if manifest["version"] != 1:
                raise ValueError("Unknown corpus manifest version")
            parts = {}
            texts = {}
            total = empty = 0
            for group in manifest["groups"]:
                if sum(part[2] for part in group["parts"]) != group["count"]:
                    raise ValueError("Collection count mismatch")
                total += group["count"]
                for end, identifier, count in group["parts"]:
                    parts[identifier] = (end, count)

            def validate(identifier):
                obj = read_object(identifier)
                if identifier in parts:
                    end, count = parts[identifier]
                    suffixes = [row["suffix"] for row in obj]
                    if (
                        len(obj) != count
                        or sorted(set(suffixes)) != suffixes
                        or suffixes[-1] != end
                    ):
                        raise ValueError("Invalid research record chunk " + identifier)
                    for row in obj:
                        retained = row.get("file")
                        if retained and "object" in retained:
                            texts.setdefault(retained["object"], {})[row["key"]] = (
                                retained["sha256"]
                            )
                        elif (
                            retained
                            and digest(retained["text"].encode()) != retained["sha256"]
                        ):
                            raise ValueError("Retained research file digest mismatch")
                    return sum(
                        (not row["fields"] or set(row["fields"]) == {"availability"})
                        and not (
                            row.get("file")
                            or row.get("upstream")
                            or row.get("external_artifacts")
                            or row.get("check_output")
                        )
                        for row in obj
                    )
                return 0

            def validate_texts(identifier):
                held = read_object(identifier)
                for key, expected in texts[identifier].items():
                    if digest(held[key].encode()) != expected:
                        raise ValueError("Retained research file digest mismatch")

            objects = set(parts) | set(manifest["index"].values())
            objects.update(g["search"] for g in manifest["groups"] if g.get("search"))
            empty = sum(pool.map(validate, sorted(objects - verified)))
            files = {f for g in manifest["groups"] for f in g.get("files", [])}
            if not files.issuperset(texts):
                raise ValueError("Research file object missing from the inventory")
            list(pool.map(validate_texts, sorted(texts)))
            objects |= files
            # The list of reported errors, and the index that the search reads.
            if manifest.get("errors"):
                read_object(manifest["errors"])
                objects.add(manifest["errors"])
            # The links between results: one list for each paper, and one map of them all.
            # Beside them the open work, the accepted answers the collections were made from and the errors as reviewed.
            for name in [*(manifest.get(k) for k in ("graph", "jobs", "findings", "instructions", "measured")), *manifest.get("accepted", []), *(g.get(k) for g in manifest["groups"] for k in ("links", "needs"))]:
                if name:
                    read_object(name)
                    objects.add(name)
            if manifest.get("find"):
                find = read_object(manifest["find"])
                index = {manifest["find"], *find["blocks"], *find["shards"].values()}
                list(pool.map(read_object, sorted(index - verified)))
                objects |= index
            verified.update(objects)
            if snapshot == head["snapshot"]:
                if (
                    manifest["commit"] != head["commit"]
                    or manifest["exporter"] != head["exporter"]
                ):
                    raise ValueError("Corpus pointer differs from manifest")
                if set(head["objects"]) != objects | {snapshot}:
                    raise ValueError("Incomplete corpus object set")
                if "coverage" in manifest and manifest["coverage"] != {
                    "records": total,
                    "locator_only": empty,
                }:
                    raise ValueError(
                        "Offline research coverage differs from the published inventory"
                    )
                stats.update(
                    collections=len(manifest["groups"]),
                    records=total,
                    locator_only=empty,
                )
            snapshot = manifest.get("previous")
    feed_bytes = upstream.get(FEED)
    feed = json.loads(feed_bytes)
    ids = [r["id"] for r in feed["rows"]]
    if not ids or len(set(ids)) != len(ids) or not feed["checked_at"]:
        raise ValueError("Invalid theorem feed")
    cloud_pointer = upstream.get("collections/cloud/current.json")
    cloud = json.loads(cloud_pointer)
    if cloud["snapshot"] not in cloud["versions"]:
        raise ValueError("Missing cloud source snapshot")
    for version in cloud["versions"]:
        if not HEX.fullmatch(version):
            raise ValueError("Invalid cloud source version")
        key = "collections/cloud/" + version + ".json"
        data = disk.get(key) if disk.path(key).exists() else upstream.get(key)
        if digest(data) != version:
            raise ValueError("Cloud source inventory digest mismatch")
        if version == cloud["snapshot"]:
            groups = json.loads(data)["groups"]
            if (
                sum(g["objects"] for g in groups) != cloud["objects"]
                or sum(g["bytes"] for g in groups) != cloud["bytes"]
            ):
                raise ValueError("Cloud research inventory totals differ")
        disk.put(key, data)
    replace("collections/cloud/current.json", cloud_pointer)
    stats["cloud_objects"] = cloud["objects"]
    event = feed.get("event")
    seen_events = set()
    while event:
        if not HEX.fullmatch(event) or event in seen_events:
            raise ValueError("Invalid proof event chain")
        seen_events.add(event)
        key = "feeds/proof-events/" + event + ".json"
        data = disk.get(key) if disk.path(key).exists() else upstream.get(key)
        if digest(data) != event:
            raise ValueError("Proof observation digest mismatch")
        disk.put(key, data)
        event = json.loads(data).get("previous")
    stats["proof_event_batches"] = len(seen_events)
    replace(FEED, feed_bytes)
    replace(HEAD, pointer)
    return dict(
        stats,
        snapshot=head["snapshot"],
        snapshots=len(seen),
        targets=len(ids),
        proof_statuses=dict(Counter(r["status"] for r in feed["rows"])),
    )
