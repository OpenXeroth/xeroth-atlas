"""Check the frozen Atlas register, its licensed proof bytes and the native lookup."""
import gzip
import hashlib
import json

PREFIX = "imports/historical-proof-sources/"
MANIFEST = "604016fcb92f1fdbec3961bdbefa57ace628a6c4a868231048f61c6376d3d426"
INDEX = "0c02f9c0c99ce416a1dcfe769305dac69251fe6247f3b3d33a85d175ae328709"
LICENSE = "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4"
REGISTER = "026e400612bd618ab051f6e8abeff9d634485df7a010be4143bf899880c4d7bb"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def submission_index(feed_bytes, manifest_bytes, read_part):
    manifest = json.loads(manifest_bytes)
    feed = json.loads(feed_bytes)
    entries = {}
    for record in feed["rows"]:
        for submission in record["submissions"]:
            sid = submission["id"]
            if sid in entries:
                raise ValueError("Repeated returned submission ID")
            entries[sid] = {"theorem": record["id"], "returned": True}
    parts = [read_part(key) for key in manifest["parts"]]
    for data, key in zip(parts, manifest["parts"], strict=True):
        if digest(data) != key:
            raise ValueError("Archived proof partition differs")
    for target, (part, offset, length, fingerprint) in manifest["targets"].items():
        compressed = parts[part][offset:offset + length]
        if digest(compressed) != fingerprint:
            raise ValueError("Archived proof bundle differs")
        record = json.loads(gzip.decompress(compressed))
        if record["id"] != target or record["snapshot"] != manifest["snapshot"]:
            raise ValueError("Wrong source snapshot or theorem")
        for submission in record["submissions"]:
            row = entries.setdefault(submission["id"], {"theorem": target, "returned": False})
            sha = digest(submission["original"].encode())
            if row["theorem"] != target or "original_sha256" in row or sha != submission["original_sha256"]:
                raise ValueError("Submission identity, bytes or target differs")
            row["original_sha256"] = sha
    return json.dumps({"register_sha256": digest(feed_bytes), "source_manifest_sha256": digest(manifest_bytes), "submissions": entries},
                      ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()


def restore(mirror, register):
    if digest(register) != REGISTER:
        raise ValueError("Historical theorem register differs from its frozen digest")

    def checked(key, expected):
        raw = mirror.get(PREFIX + key)
        if digest(raw) != expected:
            raise ValueError("Historical proof object differs: " + key)
        return raw

    manifest = checked(MANIFEST, MANIFEST)
    metadata = json.loads(manifest)
    checked(metadata["snapshot"] + "/LICENSE", LICENSE)
    published = checked(INDEX, INDEX)
    computed = submission_index(register, manifest, lambda key: mirror.get(PREFIX + key))
    if computed != published:
        raise ValueError("Historical submission index differs from the original proof bundles")
    rows = json.loads(computed)["submissions"]
    return {
        "theorem_bundles": len(metadata["targets"]),
        "submissions": len(rows),
        "licensed_originals": sum("original_sha256" in row for row in rows.values()),
        "index_sha256": INDEX,
    }
