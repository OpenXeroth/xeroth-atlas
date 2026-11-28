"""Publish a reviewed bundle to the single hosted writer."""

import base64
import json
import os
from pathlib import Path
from urllib.request import Request
from urllib.parse import urlsplit
from .records import bundle, canonical


def publish(directory, url, credential):
    manifest, changes = bundle(directory)
    origin = urlsplit(url)
    if (
        origin.scheme != "https"
        or origin.path not in ("", "/")
        or origin.query
        or origin.fragment
        or origin.username
    ):
        raise ValueError("Supply the explicit HTTPS writer origin")
    token = Path(credential).read_text().strip()
    files = {}
    for _, r in changes:
        for a in r["content"]["artifacts"]:
            h = a["sha256"]
            files[h] = base64.b64encode(
                (directory / "objects" / h).read_bytes()
            ).decode()
    # The canonical byte representation is part of this privileged interchange.
    data = canonical(
        dict(manifest=manifest, records=[r for _, r in changes], files=files)
    )
    req = Request(
        url.rstrip("/") + "/internal/publication",
        data=data,
        headers={
            "Content-Type": "application/json",
            "User-Agent": "XerothAtlas-Publisher/0.1",
            "Authorization": "Bearer " + token,
        },
    )
    if (
        origin.hostname
        and origin.hostname.startswith("xeroth-atlas-preview.")
        and os.environ.get("ATLAS_PREVIEW_KEY")
    ):
        req.add_header("x-atlas-preview", os.environ["ATLAS_PREVIEW_KEY"])
    import urllib.request

    class SameOrigin(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            raise ValueError("Hosted writer redirected; verify origin")

    return json.load(urllib.request.build_opener(SameOrigin).open(req, timeout=80))
