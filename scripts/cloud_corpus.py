"""Publish Atlas research collections and retain the released desk catalogue."""
import argparse
import gzip
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import dependencies
import sync_aether as corpus

ORIGIN = "https://atlas.xeroth.ai"
PUBLIC = "https://archive.atlas.xeroth.ai/"
PREFIX = PUBLIC + "collections/aether/"
GIT = "git@github.com:OpenXeroth/xeroth-atlas-research.git"
HEADERS = {"User-Agent": "Xeroth-Atlas-Collections/1", "Cache-Control": "no-cache"}


def read(url, **kwargs):
    with urlopen(Request(url, headers={**HEADERS, **kwargs.pop("headers", {})}, **kwargs), timeout=90) as response:
        return response.read()


def identity(endpoint):
    token = read("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?"
                 + urlencode({"audience": endpoint}), headers={"Metadata-Flavor": "Google"}).decode().strip()
    return {**HEADERS, "Authorization": "Bearer " + token}


def verify(root, head):
    manifest = json.loads(gzip.decompress(read(PREFIX + head["snapshot"] + ".gz")))
    titles = {g["paper_version"]: {"title": g["bibliographic_title"], **{k: g[k] for k in corpus.DETAILS if g.get(k) or g.get(k) == []}}
              for g in manifest["groups"] if g.get("bibliographic_title")}
    errors, accepted = corpus.published_errors(head), corpus.published_accepted(head)
    written = corpus.accepted_work.write_records(root / "aether2/records", accepted["answers"])
    hashes = set()

    def store(obj):
        key = corpus.packed(obj)[0]
        hashes.add(key)
        return key

    result = corpus.project(root, head["commit"], dependencies.index(root / "aether2/records"), store, titles,
                            errors=errors, accepted=accepted, written=written)
    result.update(previous=manifest["previous"], exporter=manifest["exporter"])
    corpus.earlier_states.note(result, corpus.published, store)
    snapshot = store(result)
    if result != manifest or hashes != set(head["objects"]) or snapshot != head["snapshot"]:
        differing = [k for k in result if result[k] != manifest[k]]
        raise ValueError(f"Projection differs in {differing}, {len(hashes-set(head['objects']))} new objects")
    return {"snapshot": snapshot, "objects": len(hashes), "records": manifest["coverage"]["records"]}


def refresh(folder, publish):
    head = json.loads(read(PREFIX + "current.json"))
    key = folder / "key"
    shutil.copyfile("/secrets/git/key", key)
    key.chmod(0o600)
    env = dict(os.environ, GIT_SSH_COMMAND=f"ssh -i {key} -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/app/github_known_hosts")
    def git(*args):
        return subprocess.check_output(["git", *args], env=env, text=True).strip()

    commit = git("ls-remote", "--exit-code", GIT, "refs/heads/main").split()[0] if publish else head["commit"]
    endpoint = ORIGIN + "/internal/aether/"
    if publish and corpus.current(head, commit, ORIGIN, identity(endpoint)):
        key.unlink()
        observation = json.loads(read(endpoint + "observed", method="PUT", data=b"",
                                     headers={**identity(endpoint), "X-Atlas-Base": head["snapshot"]}))
        receipt = {"observed": observation["snapshot"]}
    else:
        root = folder / "repo"
        git("clone", "-q", "--no-checkout", "--no-tags", "--single-branch", "--branch", "main", GIT, str(root))
        key.unlink()
        git("-C", str(root), "checkout", "-q", "--detach", commit)
        if publish:
            corpus.sync(root, commit, ORIGIN, identity(endpoint), index=dependencies.index)
            latest = json.loads(read(endpoint + "head", headers=identity(endpoint)))
            if latest["commit"] != commit:
                raise ValueError("Published corpus revision differs from the requested revision")
            receipt = {"published": latest["snapshot"], "objects": len(latest["objects"])}
        else:
            receipt = verify(root, head)
    print(json.dumps({"commit": commit, **receipt}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--publish", action="store_true")
    with tempfile.TemporaryDirectory() as temp:
        refresh(Path(temp), parser.parse_args().publish)
