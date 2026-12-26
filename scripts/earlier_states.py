"""Where a record of a paper stood in another state before, so that an exact link to that state keeps opening.

The site computes a record's exact revision from its title, its fields and its file. When one of these changes, the newest
collection no longer holds the revision that a link names. Every earlier collection is kept, so it is enough to note which part of
which collection holds the record as it was.

Often only this program changed, and it sets the same record out differently. Its file and its standing are then the same. A note
says so, and the record keeps the revision that it had first: work that rests on it needs no new check."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json

# What the site computes a revision from, besides the paper: sourceView in site/aether.mjs. The first two are how a record is set out.
STATE = ("title", "fields", "blob", "path", "source_project", "record")


def state(row):
    """What tells one state of a record from another, and what tells whether two of them say the same. What a record with a file
    says stands in the file, except whether it is withdrawn. A reported error or a table has no file, so all its fields count."""
    told, fields = [row.get(k) for k in STATE], row.get("fields") or {}
    said = [*told[2:], fields.get("withdrawal") if row.get("blob") else fields]
    return tuple(hashlib.sha256(json.dumps(x, sort_keys=True).encode()).digest()[:16] for x in (told, said))


def note(manifest, read, store):
    """Give each paper of a new collection the parts that hold a record of it in another state, the newest first. Those that say
    the same as the record does now come with True.

    It compares the collection with the one before it. Where that one has no such notes, it goes further back, to the first
    collection that holds papers only."""
    with ThreadPoolExecutor(8) as pool:
        line, slugs, notes, states = [(None, manifest)], {}, {}, {}
        snapshot = manifest["previous"]
        while snapshot:
            before = read(snapshot)
            if any(g["family"] != "Papers" for g in before["groups"]):
                break
            line.insert(0, (snapshot, before))
            if "former" in before:
                held = [g for g in [*before["groups"], *before["former"]] if g.get("earlier")]
                notes = {g["identity"]: kept for g, kept in zip(held, pool.map(read, [g["earlier"] for g in held]))}
                slugs = {g["identity"]: g["slug"] for g in before["former"]}
                break
            snapshot = before.get("previous")
        for (snapshot, before), (_, after) in zip(line, line[1:]):
            now = {g["identity"]: {p[1] for p in g["parts"]} for g in after["groups"]}
            changed = []
            for g in before["groups"]:
                slugs[g["identity"]] = g["slug"]
                had, has = {p[1] for p in g["parts"]}, now.get(g["identity"], set())
                if had - has:
                    changed.append((g["identity"], sorted(had - has), has - had))
            missing = sorted({p for _, old, new in changed for p in [*old, *new]} - states.keys())
            for part, rows in zip(missing, pool.map(read, missing)):
                states[part] = {r["suffix"]: state(r) for r in rows}
            for paper, old, new in changed:
                current = {suffix: was for part in new for suffix, was in states[part].items()}
                for part in old:
                    for suffix, was in states[part].items():
                        here = current.get(suffix)
                        if here != was:
                            same = here is not None and here[1] == was[1]
                            held = notes.setdefault(paper, {}).get(suffix, [])
                            notes[paper][suffix] = [[part, snapshot, True], *held] if same else [[part, snapshot], *(n[:2] for n in held)]
    papers = {g["identity"]: g for g in manifest["groups"]}
    # A paper that is read again from the start leaves the collections for a time. Links to its records stay good.
    manifest["former"] = [dict(identity=p, slug=slugs[p], family="Papers", earlier=store(notes[p])) for p in sorted(notes.keys() - papers.keys())]
    for paper in sorted(notes.keys() & papers.keys()):
        papers[paper]["earlier"] = store(notes[paper])
