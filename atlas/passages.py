"""Verify the exact bytes and position of a short passage without retaining the paper."""

import hashlib
import json
from pathlib import Path
import re

WIDTH = 16


def hashed(prefix, *data):
    h = hashlib.sha256(prefix)
    for part in data:
        h.update(part)
    return h.digest()


def merkle_levels(raw):
    nodes = [hashed(b"\0", raw[i : i + WIDTH]) for i in range(0, len(raw), WIDTH)]
    layers = [nodes]
    while len(nodes) > 1:
        nodes = [
            hashed(b"\1", nodes[i], nodes[min(i + 1, len(nodes) - 1)])
            for i in range(0, len(nodes), 2)
        ]
        layers.append(nodes)
    return layers


def verify_source_authority(attestation, file_sha256):
    from base64 import b64decode
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives.serialization import load_der_public_key
    from .records import canonical
    keys = json.loads((Path(__file__).resolve().parents[1]/"schemas/source-authorities.json").read_bytes())
    try:
        a = dict(attestation)
        signature = b64decode(a.pop("signature"), validate=True)
        public = load_der_public_key(b64decode(keys[a["key"]], validate=True))
        public.verify(signature,canonical(a))
        source = a["source"]
        if (a["protocol"] != "atlas.publisher-file/1" or a["file_sha256"] != file_sha256
                or source["source"] != "https://arxiv.org/src/"+source["paper"]
                or type(source["size"]) is not int or not 0 < source["size"] <= 2_000_000):
            raise ValueError("Invalid publisher file")
        return source
    except (KeyError, TypeError, ValueError, InvalidSignature) as error:
        raise ValueError("Publisher attestation did not verify") from error


def verify_passage(w):
    attested = None
    if isinstance(w, dict) and w.get("checker") == "atlas.source-passage/2":
        w = dict(w)
        attested = verify_source_authority(w.pop("attestation",None), w.get("file_sha256"))
        w["checker"] = "atlas.source-passage/1"
    if (
        not isinstance(w, dict)
        or set(w) != {"checker", "file_sha256", "offset", "quote", "chunks"}
        or w["checker"] != "atlas.source-passage/1"
    ):
        raise ValueError("Invalid passage receipt")
    registry = json.loads(
        (
            Path(__file__).resolve().parents[1] / "schemas/source-passages.json"
        ).read_bytes()
    )
    entry = attested or (
        registry.get(w["file_sha256"]) if isinstance(w["file_sha256"], str) else None
    )
    start, quote = w["offset"], w["quote"]
    if not entry or type(start) is not int or not isinstance(quote, str):
        raise ValueError("Unknown source, offset or quote")
    quoted = quote.encode()
    if (
        not 1 <= len(quoted) <= 160
        or not quote.strip()
        or start < 0
        or start + len(quoted) > entry["size"]
    ):
        raise ValueError("Passage exceeds the source or excerpt limits")
    first, last = start // WIDTH, (start + len(quoted) - 1) // WIDTH
    chunks = w["chunks"]
    if not isinstance(chunks, list) or len(chunks) != last - first + 1:
        raise ValueError("Missing passage chunk")
    data = bytearray()
    for idx, chunk in enumerate(chunks, first):
        if (
            not isinstance(chunk, dict)
            or set(chunk) != {"data", "siblings"}
            or not isinstance(chunk["data"], str)
            or not re.fullmatch(r"(?:[0-9a-f]{2}){1,16}", chunk["data"])
        ):
            raise ValueError("Invalid passage chunk")
        leaf = bytes.fromhex(chunk["data"])
        if len(leaf) != min(WIDTH, entry["size"] - idx * WIDTH):
            raise ValueError("Incorrect chunk length")
        n = (entry["size"] + WIDTH - 1) // WIDTH
        at = idx
        h = hashed(b"\0", leaf)
        data.extend(leaf)
        siblings = chunk["siblings"]
        if not isinstance(siblings, list) or len(siblings) != (n - 1).bit_length():
            raise ValueError("Incorrect passage path length")
        for item in siblings:
            if not isinstance(item, str) or not re.fullmatch(r"[0-9a-f]{64}", item):
                raise ValueError("Invalid sibling hash")
            other = bytes.fromhex(item)
            if at % 2 == 0 and at + 1 == n and other != h:
                raise ValueError("Invalid odd node")
            h = hashed(b"\1", other, h) if at % 2 else hashed(b"\1", h, other)
            at //= 2
            n = (n + 1) // 2
        if h.hex() != entry["root"]:
            raise ValueError("Passage does not match the pinned source")
    if data[start % WIDTH : start % WIDTH + len(quoted)] != quoted:
        raise ValueError("Quoted text differs from the source at this byte offset")
    return entry
