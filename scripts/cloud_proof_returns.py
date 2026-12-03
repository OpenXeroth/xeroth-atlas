"""Refresh the 140 historical mission returns on a finite Cloud Run job."""

import argparse
import gzip
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import dependencies
from sync_proof_returns import collect

ORIGIN = "https://atlas.xeroth.ai"
ENDPOINT = ORIGIN + "/internal/proof-returns"
HEADERS = {"User-Agent": "Xeroth-Atlas-Historical-Returns", "Cache-Control": "no-cache"}


def fetch(url, **kwargs):
    with urlopen(Request(url, **kwargs), timeout=90) as response:
        return json.load(response)


def upstream_reader():
    token = fetch("https://prove2.me/api/v1/agent/refresh",
                  headers={"Content-Type": "application/json"},
                  data=json.dumps({"api_key": Path("/secrets/legacy/key").read_text().strip()}).encode())["access_token"]

    def read(path):
        try:
            return 200, fetch("https://prove2.me/api/v1" + path, headers={"Authorization": "Bearer " + token})
        except HTTPError as err:
            return err.code, None

    return read


def refresh(root, publish):
    prior = fetch("https://archive.atlas.xeroth.ai/feeds/aether-proofs.json", headers=HEADERS)
    captain = root / "captain"
    with gzip.open("/secrets/captain/links.gz", "rt") as stream:
        for filename, metadata in json.load(stream).items():
            path = Path(filename)
            if path.is_absolute() or ".." in path.parts or path.name != "proposal.json":
                raise ValueError("Invalid retained proposal path")
            target = captain / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(metadata))
    key = root / "read-key"
    shutil.copyfile("/secrets/git/key", key)
    key.chmod(0o600)
    source = root / "source"
    env = dict(os.environ, GIT_SSH_COMMAND=f"ssh -i {key} -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/app/github_known_hosts")
    def git(*args):
        return subprocess.check_output(["git", "-C", source, *args], env=env, text=True).strip()
    source.mkdir()
    git("init", "-q")
    git("fetch", "-q", "--depth=1", "git@github.com:OpenXeroth/xeroth-atlas-research.git",
        "refs/heads/main" if publish else prior["aether_commit"])
    git("checkout", "-q", "--detach", "FETCH_HEAD")
    key.unlink()
    revision = git("rev-parse", "HEAD")
    citations = fetch(ORIGIN + "/api/v1/aether?view=theorem-sources", headers=HEADERS)
    feed = collect(source, revision, prior, captain, citations["sources"], read=upstream_reader(), index=dependencies.index)
    missions = {m for row in feed["rows"] for m in row.get("missions", [])}
    if not publish:
        fields = ("id", "environment", "theorem", "papers", "sources", "missions", "status", "submissions")
        def rows(batch):
            return {r["id"]: [r.get(k) for k in fields] for r in batch["rows"]}
        old, new = rows(prior), rows(feed)
        changed = sorted(k for k in old.keys() | new.keys() if old.get(k) != new.get(k))
        print(json.dumps(dict(revision=revision, targets=len(new), missions=len(missions), changed=len(changed),
                              examples=changed[:8], compared_at=prior["checked_at"])), flush=True)
        if changed:
            raise ValueError("Historical feed differs from the published revision")
        return
    request = Request("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?"
                      + urlencode({"audience": ENDPOINT}), headers={"Metadata-Flavor": "Google"})
    with urlopen(request, timeout=10) as response:
        identity = response.read().decode().strip()
    receipt = fetch(ENDPOINT, method="PUT", data=json.dumps(feed, separators=(",", ":")).encode(),
                    headers={**HEADERS, "Authorization": "Bearer " + identity, "Content-Type": "application/json",
                             "X-Atlas-Previous-Check": prior["checked_at"]})
    if receipt["checked_at"] != feed["checked_at"] or receipt["targets"] != len(feed["rows"]):
        raise ValueError("Published feed receipt differs")
    print(json.dumps(dict(**receipt, revision=revision, missions=len(missions))))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--publish", action="store_true")
    with tempfile.TemporaryDirectory() as directory:
        refresh(Path(directory), parser.parse_args().publish)
