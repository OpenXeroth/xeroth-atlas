"""Index the source project's cloud holdings without transferring their data to Atlas."""

import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import urlencode
from urllib.request import Request, urlopen


BUCKETS = ("aether-xeroth-memory", "aether-xeroth-evidence")
# Operational queues, private escalation paths and content caches are counted as a whole.
GROUP_BY_STUDY = {
    "cards",
    "certifications",
    "certification_runs",
    "certified_observables",
    "_archived_certified_observables",
    "field_maps",
    "qualification",
    "qualifications",
    "deferred",
    "labels",
    "research",
    "prove",
}
INDIVIDUAL = {
    "certifications",
    "certified_observables",
    "_archived_certified_observables",
    "deferred",
    "labels",
    "cards",
}
SAFE = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._=-]{0,150}")


def collect(bucket, token):
    groups = {}
    hashes = defaultdict(hashlib.sha256)
    page = None
    while True:
        params = {
            "fields": "nextPageToken,items(name,generation,crc32c,size,updated,timeDeleted)",
            "maxResults": 1000,
            "versions": "true",
        }
        if page:
            params["pageToken"] = page
        address = (
            "https://storage.googleapis.com/storage/v1/b/"
            + bucket
            + "/o?"
            + urlencode(params)
        )
        req = Request(address, headers={"Authorization": "Bearer " + token})
        with urlopen(req, timeout=60) as r:
            result = json.load(r)
        for obj in result.get("items", []):
            path = obj["name"].split("/")
            family = path[0]
            # A directory may contain private submissions or arbitrary job input. Only publish known scientific namespaces.
            prefix = (
                family
                if family in GROUP_BY_STUDY
                or family
                in {
                    "lakehouse",
                    "aether2",
                    "batch",
                    "corpora",
                    "ci",
                    "jobs",
                    "autonomous",
                    "escalations",
                    "optics",
                }
                else ""
            )
            take = 3 if family == "research" else 2
            if (
                family in GROUP_BY_STUDY
                and len(path) > take
                and all(SAFE.fullmatch(x) for x in path[1:take])
            ):
                prefix = "/".join(path[:take])
            if family == "field_maps" and len(path) > 1 and path[1] == "_content_cache":
                prefix = "field_maps/_content_cache"
            row = groups.setdefault(
                prefix,
                dict(
                    bucket=bucket,
                    prefix=prefix,
                    objects=0,
                    bytes=0,
                    noncurrent=0,
                    noncurrent_bytes=0,
                    updated="",
                ),
            )
            old = bool(obj.get("timeDeleted"))
            row["noncurrent" if old else "objects"] += 1
            row["noncurrent_bytes" if old else "bytes"] += int(obj["size"])
            row["updated"] = max(row["updated"], obj["updated"])
            hashes[prefix].update(
                json.dumps(
                    [obj["name"], obj["generation"], obj["crc32c"]],
                    separators=(",", ":"),
                ).encode()
                + b"\n"
            )
            if (
                family in INDIVIDUAL
                and prefix.count("/") == 1
                and len(path) == 3
                and SAFE.fullmatch(path[-1])
                and path[-1].endswith(".json")
            ):
                row.setdefault("references", []).append(
                    dict(
                        noncurrent=old,
                        name=path[-1],
                        generation=obj["generation"],
                        crc32c=obj["crc32c"],
                        bytes=int(obj["size"]),
                    )
                )
        page = result.get("nextPageToken")
        if not page:
            break
    for prefix, row in groups.items():
        row["fingerprint"] = hashes[prefix].hexdigest()
    return [groups[k] for k in sorted(groups)]


def projection():
    if os.environ.get("CLOUD_RUN_JOB"):
        # The job uses its assigned service account. No SSH or credential file is needed.
        req = Request(
            "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
            headers={"Metadata-Flavor": "Google"},
        )
        with urlopen(req, timeout=10) as response:
            token = json.load(response)["access_token"]
    else:
        token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    with ThreadPoolExecutor(max_workers=2) as pool:
        buckets = list(pool.map(lambda b: collect(b, token), BUCKETS))
    if not all(buckets):
        raise ValueError("Incomplete source bucket inventory")
    return {"groups": [r for rows in buckets for r in rows]}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--source-host")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--key", type=Path)
    mode.add_argument("--check", action="store_true", help="Compare the inventory with the public snapshot without publishing")
    args = p.parse_args()
    if args.source_host:
        if not args.key:
            p.error("--source-host requires --key")
        data = subprocess.check_output(
            ["ssh", "-o", "BatchMode=yes", args.source_host, "python3", "-"],
            input=Path(__file__).read_bytes(),
            timeout=900,
        )
    else:
        data = json.dumps(projection(), separators=(",", ":")).encode()
    if args.check:
        request = Request(
            "https://atlas.xeroth.ai/api/v1/cloud-collections",
            headers={"User-Agent": "Xeroth-Atlas-Source-Inventory"},
        )
        with urlopen(request, timeout=60) as response:
            published = json.load(response)["snapshot"]
        local = hashlib.sha256(data).hexdigest()
        print(json.dumps({"computed": local, "published": published, "match": local == published}))
        if local != published:
            raise SystemExit(1)
    elif args.key:
        req = Request(
            "https://atlas.xeroth.ai/internal/cloud-collections",
            data=data,
            headers={
                "User-Agent": "Xeroth-Atlas-Source-Inventory",
                "Content-Type": "application/json",
                "Authorization": "Bearer " + args.key.read_text().strip(),
            },
        )
        with urlopen(req, timeout=60) as r:
            print(r.read().decode())
    else:
        print(data.decode())
