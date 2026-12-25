"""The instructions of Atlas's own paper reader with their versions, and how each set of instructions did on known faults.

Both come from the research repository. Its preflight refuses a text whose version is not listed there."""

import json

SETS, RUNS = "referee/instructions.json", "referee/instruction_runs.json"
# What Atlas publishes of a run. The cases, the answers and which fault was missed stay private.
RUN = ("set", "sha256", "model", "effort", "date", "faults", "found", "sound", "passed")


def held(root, name, nothing):
    path = root / name
    return json.loads(path.read_text()) if path.exists() else nothing


def text(root, parts):
    """The files that make up one text, joined as the reader's scripts join them."""
    return "\n".join((root / part).read_text().rstrip("\n") for part in parts)


def texts(root, clean=lambda t: t):
    """The texts as the site shows them. Folders of the machine that runs them are taken out, and the SHA-256 is that of the whole text."""
    out = []
    for name, s in held(root, SETS, {}).items():
        whole = text(root, s["parts"])
        shown = clean(whole)
        out.append(dict(id=name, title=s["title"], versions=s["versions"], text=shown, **({} if shown == whole else dict(folders=True))))
    return out


def runs(root):
    return [{k: r[k] for k in RUN} for r in held(root, RUNS, [])]


def read_under(root, record):
    """Which version of each text produced a recorded paper, and the model where the harness wrote it down.

    A line of harness.txt is `stage commit`, and since 25 December 2026 `stage commit provider model digest`."""
    path = record / "harness.txt"
    sets = {s["stage"]: (name, s) for name, s in held(root, SETS, {}).items()}
    found = {}
    for line in path.read_text().splitlines() if path.exists() else []:
        stage, commit, *made = line.split()
        if stage not in sets:
            continue
        name, s = sets[stage]
        sha = made[2] if len(made) == 3 else next((v["sha256"] for v in s["versions"] if commit in v.get("commits", [])), None)
        if sha:
            found[stage] = dict(set=name, sha256=sha, **(dict(model=made[1]) if len(made) == 3 else {}))
    return found
