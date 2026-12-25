"""Authenticated operations for the active private Atlas writer."""

import json
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


def call(config, operation, payload=None):
    cfg = Path(config)
    settings = json.loads(cfg.read_bytes())["vars"]
    origin = settings["NATIVE_ORIGIN"]
    if urlsplit(origin).scheme != "https":
        raise ValueError("Hosted operations require HTTPS")
    token = cfg.with_suffix(".store-key").read_text().strip()
    headers = {
        "User-Agent": "Xeroth-Atlas-Storage-Operator/1",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
    }
    # Restricted previews require their separate outer access credential.
    secrets_file = cfg.with_name(cfg.stem + "-secrets.json")
    if secrets_file.exists():
        preview = json.loads(secrets_file.read_bytes()).get("PREVIEW_KEY")
        if preview:
            headers["x-atlas-preview"] = preview
    if isinstance(payload, bytes):
        headers["Content-Type"] = "application/octet-stream"
    req = Request(
        origin + "/internal/native/" + operation,
        data=payload if isinstance(payload, bytes) else json.dumps(payload or {}).encode(),
        headers=headers,
    )
    with urlopen(req, timeout=300) as result:
        return json.load(result)
