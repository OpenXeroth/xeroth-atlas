"""Inspect an Atlas pull request against the source of an installed release."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

REPO = "OpenXeroth/xeroth-atlas"
ROOT = Path(__file__).resolve().parents[1]
CLOSURES = """query($number:Int!,$endCursor:String) {
  repository(owner:"OpenXeroth",name:"xeroth-atlas") {
    pullRequest(number:$number) {
      closingIssuesReferences(first:100,after:$endCursor) {
        nodes { number url repository { nameWithOwner } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}"""


def run(*args):
    return subprocess.check_output(args, cwd=ROOT)


def github(route, pages=False):
    options = ["--paginate", "--slurp"] if pages else []
    body = json.loads(run("gh", "api", *options, "repos/" + REPO + route))
    return [row for page in body for row in page] if pages else body


def revision(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{40}", value):
        raise ValueError("Expected a full Git commit ID")
    return value


def released_source(manifest):
    commit = revision(manifest["commit"])
    tag = "atlas-prelaunch-" + commit[:12]
    if manifest["tag"] != tag or run("git", "rev-parse", "--verify", "refs/tags/" + tag + "^{commit}").decode().strip() != commit:
        raise ValueError("The installed source differs from the release tag")
    stage = manifest["workers"]["production"]
    digest = stage["cloud_entry_sha256"]
    if not re.fullmatch(r"[0-9a-f]{64}", digest) or digest not in stage["cloudflare_module_hashes"].values():
        raise ValueError("The production readback differs from the GCP build")
    return commit


def file_object(commit, name):
    output = run("git", "--literal-pathspecs", "ls-tree", "-z", commit, "--", name)
    if not output:
        return None
    info, filename = output.removesuffix(b"\0").split(b"\t", 1)
    mode, kind, oid = info.decode().split()
    if filename != name.encode() or kind != "blob":
        raise ValueError("Expected a regular Git file or symlink at the requested path")
    return {"mode": mode, "oid": oid}


def contributor_history(number, total, path):
    commits = github(f"/pulls/{number}/commits?per_page=100", pages=True)
    if len(commits) != total:
        raise ValueError("GitHub returned an incomplete pull request commit list")
    changes = []
    for commit in commits:
        sha = revision(commit["sha"])
        # GitHub paginates files inside each commit response.
        pages = json.loads(run("gh", "api", "--paginate", "--slurp",
                               f"repos/{REPO}/commits/{sha}?per_page=100"))
        files = [file for page in pages for file in page["files"]]
        if len(files) >= 3000:
            raise ValueError("Cannot establish complete file attribution for this commit")
        delta = next((f for f in files if f["filename"] == path or f.get("previous_filename") == path), None)
        if delta is None:
            continue
        info = commit["commit"]
        changes.append({"commit": sha, "author_id": (commit.get("author") or {}).get("id"),
                        "committer_id": (commit.get("committer") or {}).get("id"),
                        "authored_at": info["author"]["date"], "committed_at": info["committer"]["date"],
                        "signature_verified": info["verification"]["verified"],
                        "declares_coauthors": bool(re.search(r"^co-authored-by:", info["message"], flags=re.I | re.M)),
                        "file_status": delta["status"], "path": delta["filename"]})
    return changes


def inspect(release, number, path):
    deployed = released_source(release)
    if number < 1 or not path or any(part in ("", ".", "..") for part in path.split("/")):
        raise ValueError("Supply a pull request number and a repository-relative path")
    pr = github(f"/pulls/{number}")
    if not pr["merged"] or pr["base"]["ref"] != "main" or pr["base"]["repo"]["full_name"] != REPO:
        raise ValueError("This pull request has not merged into Atlas main")
    merge = revision(pr["merge_commit_sha"])
    files = github(f"/pulls/{number}/files?per_page=100", pages=True)
    if len(files) != pr["changed_files"]:
        raise ValueError("GitHub returned an incomplete pull request file list")
    change = next((row for row in files if row["filename"] == path), None)
    if not change:
        raise ValueError("The pull request did not change this path")
    git = subprocess.run(["git", "merge-base", "--is-ancestor", merge, deployed], cwd=ROOT)
    if git.returncode not in (0, 1):
        git.check_returncode()
    merged_file = file_object(merge, path)
    installed_file = file_object(deployed, path)
    if (change["status"] == "removed") != (merged_file is None):
        raise ValueError("The merge tree is inconsistent with the changed file")
    if merged_file and change["sha"] != merged_file["oid"]:
        raise ValueError("The merged file differs from the reviewed pull request")
    disposition = ("merge_outside_release" if git.returncode else
                   "same_file_state" if merged_file == installed_file else "changed_after_merge")
    pages = json.loads(run("gh", "api", "graphql", "--paginate", "--slurp", "-f", "query=" + CLOSURES,
                           "-F", f"number={number}"))
    issues = []
    for page in pages:
        rows = page["data"]["repository"]["pullRequest"]["closingIssuesReferences"]["nodes"]
        for row in rows:
            issue = {"repository": row["repository"]["nameWithOwner"], "number": row["number"], "url": row["url"]}
            if issue["repository"] == REPO:
                events = github(f"/issues/{issue['number']}/events?per_page=100", pages=True)
                issue["events"] = [{"id": e["id"], "event": e["event"], "at": e["created_at"],
                                    "actor_id": (e.get("actor") or {}).get("id"), "commit": e.get("commit_id"),
                                    "label": (e.get("label") or {}).get("name")}
                                   for e in events if e["event"] in ("labeled", "unlabeled", "closed", "reopened")]
            issues.append(issue)
    reviews = github(f"/pulls/{number}/reviews?per_page=100", pages=True)
    changes = contributor_history(number, pr["commits"], path)
    return {"repository": REPO, "repository_id": pr["base"]["repo"]["id"], "pull": number,
            "submitter_github_id": pr["user"]["id"], "merged_at": pr["merged_at"], "merge": merge,
            "deployed_source": deployed, "production_worker_version": release["workers"]["production"]["id"],
            "cloud_build": release["build"], "tag": release["tag"], "path": path, "change": change["status"],
            "previous_path": change.get("previous_filename"), "merge_tree_file": merged_file,
            "deployed_tree_file": installed_file, "source_comparison": disposition,
            "changes_to_path": changes, "closing_issue_references": issues,
            "reviews": [{"id": r["id"], "github_id": (r.get("user") or {}).get("id"), "state": r["state"],
                         "reviewed_commit": r.get("commit_id"), "submitted_at": r.get("submitted_at")}
                        for r in reviews]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release", type=Path, help="Deployment manifest with the production Worker byte readback")
    parser.add_argument("pull", type=int)
    parser.add_argument("path")
    args = parser.parse_args()
    raw = args.release.read_bytes()
    evidence = inspect(json.loads(raw), args.pull, args.path)
    evidence["deployment_manifest_sha256"] = hashlib.sha256(raw).hexdigest()
    print(json.dumps(evidence, indent=2))
