"""How the results Atlas holds use one another.

Four sources are joined, and each link says which one it came from:

- `reviewed`: a researcher compared two papers and said how one result uses the other, and two reviewers accepted it;
- `recorded`: the reader of a paper listed what a claim rests on (`depends_on` in the claim's file);
- `read`: a reader compared two papers and said how one result uses the other (`aether2/connections.tsv`);
- `found`: a program found a place where one result refers to another, or where a paper cites a paper Atlas holds
  (`aether2/uses/`). Nobody has yet said how the result is used there.

Only the first kind has been reviewed.
"""

from collections import defaultdict
import csv
import json
from pathlib import Path
import re

from claim_record import natural, numbered
from plain_tex import FRAME, MATHS, cut, readable, spelled

KINDS = ("requires", "definition", "proves", "contradicts", "corrects", "cites")
# Two results can be linked more than once. The strongest account of the use is the one the map follows.
RANK = {"reviewed": 0, "read": 1, "recorded": 2, "proof": 3, "statement": 4, "text": 5}
SHOWN = (
    ("Theorem", r"Theorems?|Thms?"), ("Lemma", r"Lemmas?|Lem"), ("Proposition", r"Propositions?|Props?"), ("Corollary", r"Corollar(?:y|ies)|Cor"),
    ("Conjecture", "Conjecture"), ("Definition", r"Definitions?|Def"), ("Assumption", r"Assumptions?"), ("Algorithm", r"Algorithms?|Alg"),
    ("Remark", r"Remarks?"), ("Example", r"Examples?"), ("Table", r"Tables?|Tab"), ("Figure", r"Figures?|Figs?"), ("Equation", r"Equations?|Eqs?|Eqns?"),
)
NUMBER = r"\(?([A-Z]?\.?\d+(?:\.\d+)*[a-z]?|[IVX]+)\)?"


def label(location):
    """The short name of the place a claim stands in, such as Theorem 4.1. A stated result comes before a section."""
    for name, pattern in SHOWN:
        m = re.search(rf"\b(?i:{pattern})\.?[\s~]*{NUMBER}(?![\w])", location)
        if m:
            return f"{name} ({m[1]})" if name == "Equation" else f"{name} {m[1].strip('.')}"
    m = re.search(r"(?:§|\b(?:Section|Sec\.?|Supplement|Appendix|App\.?)\s*)([A-Z]?\.?\d*(?:\.\d+)*)", location)
    if m and m[1]:
        return ("Appendix " if m[1][0].isalpha() or "pp" in m[0] else "Section ") + m[1].strip(".")
    return ""


def load(root):
    """The table of read connections, and the places found in each paper."""
    table = Path(root) / "aether2/connections.tsv"
    read = []
    if table.is_file():
        with table.open(newline="", encoding="utf-8") as stream:
            read = list(csv.DictReader(stream, delimiter="\t", quoting=csv.QUOTE_NONE))
    places = {}
    for path in sorted((Path(root) / "aether2/uses").glob("*.jsonl")):
        places[path.stem] = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()[1:]]
    return read, places


def shorthands(root):
    """{paper: the commands that it defines for itself and that its recorded passages use}."""
    found = {}
    for path in sorted((Path(root) / "aether2/uses").glob("*.jsonl")):
        with path.open(encoding="utf-8") as lines:
            if own := json.loads(lines.readline()).get("shorthands"):
                found[path.stem] = own
    return found


def short(authors, slug):
    """How a sentence can name a paper: its first author's surname and its number."""
    names = [a.split()[-1] for a in authors or []]
    who = names[0] + (" et al." if len(names) > 2 else " and " + names[1] if len(names) == 2 else "") if names else ""
    return (who + " " if who else "") + "[" + slug.replace("_", "/") + "]"


def best_name(words, command, labels):
    """The name of a target as the sentence uses it: after the word Theorem, the target that is a theorem."""
    labels = [name for name in labels if name]
    said = re.search(r"([A-Za-z]{2,})\.?[\s~]*\(?$", words.split(command, 1)[0]) if command in words else None
    kind = "Equation" if re.match(r"\\[Ee]q", command) else said[1][:3].capitalize() if said else ""
    return next((name for name in labels if kind and name.startswith(kind)), labels[0] if labels else "")


def written_out(before, command, name):
    """A reference as a reader would say it: the paper or the result, with any place the command names."""
    if not re.match(r"\\[A-Za-z]*[cC]it", command):
        return name
    notes = [n.strip().replace("~", " ") for n in re.findall(r"\[([^\[\]]*)\]", command.split("{")[0])]
    first, last = (notes[0], notes[1]) if len(notes) > 1 else ("", notes[0] if notes else "")
    said = (first + " " if first else "") + name + (", " + last if last else "")
    spoken = re.match(r"\\(?:[Cc]itet|textcite|citeauthor|citealt)", command) or re.search(
        r"\b(?:of|in|by|from|to|with|and|see|following|follows?|extends?|generali[sz]es?|than|as)[\s~]*$", before)
    return said if spoken else f"({said})"


def passage(words, command, name, own=None):
    """The passage as a sentence that can be read, with the reference in question written out."""
    if command and name and command in words:
        before, after = words.split(command, 1)
        before = re.sub(r"\\(protect|S)\s*$", lambda m: "§ " if m[1] == "S" else "", before)
        if not re.match(r"\\[A-Za-z]*[cC]it", command):
            # The paper writes “Theorem \ref{x}”. The number belongs to the word before it.
            before = re.sub(rf"\b{re.escape(name.split()[0])}s?\.?[\s~]*\(?$", "", before)
            after = after.removeprefix(")") if words.split(command, 1)[0].endswith("(") and not before.endswith("(") else after
        words = before + written_out(before, command, name) + after
        # The same work can be cited twice in one passage, each time for another place in it.
        if key := re.search(r"\{[^{},]+\}$", command) if re.match(r"\\[A-Za-z]*[cC]it", command) else None:
            words = re.sub(r"\\[A-Za-z]*[cC]it\w*\*?(?:\[[^\]]*\])*" + re.escape(key[0]), lambda m: written_out(m.string[: m.start()], m[0], name), words)
    words = re.sub(r"\\hypertarget\s*\{[^{}]*\}\s*\{[^{}]*\}|^\[[^\]]*\]\s*", "", words)
    words = spelled(words, own or {}, FRAME)
    # A quotation cut inside a displayed formula keeps the words around the formula.
    cut = [m for m in re.finditer(rf"\\(begin|end)\{{(?:{MATHS})\*?\}}|\\(\[|\])", words)]
    if cut and (cut[-1][1] == "begin" or cut[-1][2] == "["):
        words = words[: cut[-1].start()].rstrip() + " …"
    if cut and (cut[0][1] == "end" or cut[0][2] == "]"):
        words = "… " + words[cut[0].end():].lstrip()
    text = re.sub(r"\s*\n\s*", " ", readable(words, own))
    if text.replace("$$", "").count("$") % 2:
        text = text[: text.rfind("$")].rstrip() + " …"
    return re.sub(r"(?:\s*…)+$", " …", text).strip()


def ends(text):
    names = [n.split("/claims/") for n in text.split()]
    return re.sub(r"v\d+$", "", names[0][0]).replace("/", "_"), [n[1] for n in names if len(n) == 2]


def link_papers(rows, record, read, places, groups, hidden, reviewed=(), ruled=None):
    """{paper: [link]} for every paper at either end of a link, and the graph of all claims.

    reviewed holds the pairs of papers whose passages two reviewers settled. Their account replaces every earlier one.
    ruled holds what reviewers decided about single uses. A use they found wrong is dropped, and its passage is open again."""
    ruled = ruled or {}
    links = defaultdict(list)
    named = {slug: defaultdict(list) for slug in rows}
    for slug, found in rows.items():
        for key, r in found.items():
            if r["kind"] == "claim" and not r["fields"].get("withdrawal") and not r.get("part_of"):
                if name := label(r["fields"].get("location", "")):
                    r["result"] = name
                for n in numbered(r["fields"].get("location", "")):
                    named[slug][n].append(key)

    def now(slug, ids):
        """The current records of some claims. A value of a table is led to its table."""
        out = []
        for c in ids:
            key = f"{slug}/claims/{c}" if c.startswith("table-") else record.current(f"{slug}/claims/{c}")
            row = rows.get(slug, {}).get(key.split("/", 1)[1]) if key else None
            if row and not row["fields"].get("withdrawal") and "availability" not in row["fields"]:
                out.append(row.get("part_of") or row["key"])
        return sorted(dict.fromkeys(out), key=natural)

    def place(slug, key):
        return label(rows[slug][key]["fields"].get("location", ""))

    def writer(slug):
        return short((groups.get(slug) or {}).get("authors"), slug)

    def own(slug):
        return (groups.get(slug) or {}).get("shorthands")

    def add(link):
        for slug in dict.fromkeys((link["from"][0], link["to"][0], link.get("seen_in", link["from"][0]))):
            links[slug].append(link)

    settled = {}
    for r in reviewed:
        a, b = r["pair"]
        if a not in rows or b not in rows:
            continue
        settled[a, b] = r["passages"]
        for u in r["uses"]:
            words = passage(u["quote"], None, None, own(a)) if u["quote"] else u["words"]
            add({"state": "reviewed", "kind": u["kind"], "from": [a, now(a, u["claims"])], "to": [b, now(b, u["targets"])], "how": u["how"], **{k: u[k] for k in ("place", "at", "mismatch") if u[k]},
                 **({"words": words} if words and not hidden(words) else {}), "record": r["record"], **({"own": True} if r["own"] else {})})
    commands = {(slug, p["words"]): p for slug, found in places.items() for p in found if "paper" in p}
    done = set()
    for r in read:
        a, from_ids = ends(r["from"])
        b, to_ids = ends(r["to"])
        seen = re.sub(r"v\d+$", "", r["seen_in"]).replace("/", "_")
        if not {a, b, seen} <= set(rows):
            raise ValueError(f"{r['id']} names a paper Atlas does not hold")
        if r["id"] in ruled and ruled[r["id"]] is None:
            continue
        found = commands.get((seen, r["words"]), {})
        words = passage(r["words"], found.get("as"), writer(b if seen == a else a), own(seen))
        done.add((seen, b if seen == a else a, r["words"]))
        if (a, b) in settled:
            continue
        decided = ruled.get(r["id"])
        add({"id": r["id"], "state": "reviewed" if decided else "read", "kind": r["kind"], "from": [a, now(a, from_ids)], "to": [b, now(b, to_ids)],
             **({"place": r["place"]} if r["place"] else {}), **({"how": r["how"]} if r["how"] else {}), **({"seen_in": seen} if seen != a else {}),
             **({"words": words} if words and not hidden(words) else {}), "source": r["file"], "read_by": r["read_by"],
             **({"record": decided["record"], **({"own": True} if decided["own"] else {})} if decided else {})})

    for slug, found in rows.items():
        for key in sorted(found, key=natural):
            r = found[key]
            if r["kind"] != "claim" or r["fields"].get("withdrawal") or not key.startswith("claims/c") or "availability" in r["fields"]:
                continue
            by_paper = defaultdict(list)
            for old in record.links(f"{slug}/{key}"):
                current = record.current(old)
                by_paper[(current or old).split("/")[0]].append((old, current))
            for other, targets in by_paper.items():
                kept, replaced, missing = [], {}, []
                for old, current in targets:
                    name = (current or old).split("/", 1)[1]
                    if current is None or name not in rows.get(other, {}):
                        missing.append(old.split("/", 1)[1])
                        continue
                    kept.append(name)
                    if current != old:
                        replaced[name] = old.split("/", 1)[1]
                kept = [k for k in dict.fromkeys(kept) if not (other == slug and k == key)]
                if kept or missing:
                    add({"state": "recorded", "kind": "requires", "from": [slug, [key]], "to": [other, kept],
                         **({"replaces": replaced} if replaced else {}), **({"missing": missing} if missing else {})})

    for slug, found in places.items():
        if slug not in rows:
            continue
        for p in found:
            here = now(slug, p.get("from", []))
            if "paper" in p:
                other = p["paper"]
                if other not in rows or (slug, other, p["words"]) in done:
                    continue
                targets = sorted({k for n in numbered(p.get("names", "")) for k in named[other].get(n, [])}, key=natural)
                name = writer(other)
            else:
                other, targets = slug, [k for k in now(slug, p["to"]) if k not in here]
                # One result recorded as several claims refers to itself.
                targets = [k for k in targets if not place(slug, k) or place(slug, k) not in {place(slug, h) for h in here}]
                if not here or not targets:
                    continue
                name = best_name(p["words"], p["as"], [place(slug, k) for k in targets])
            words = passage(p["words"], p.get("as"), name, own(slug))
            if words in settled.get((slug, other), ()):
                continue
            add({"state": "found", "in": p["in"], "from": [slug, here], "to": [other, targets], **({"place": p["names"]} if p.get("names") else {}),
                 **({"words": words} if words and not hidden(words) else {}), "source": p["file"]})
    return dict(links), graph(links, rows, groups)


def weight(link):
    return RANK[link["state"] if link["state"] != "found" else link["in"]]


def graph(links, rows, groups):
    """Every linked claim once, and one edge for each pair with the strongest account of it.

    An edge is [from, to, account]: the number of a kind in `kinds` when a reader named it, or `proof`, `statement`
    or `text` when a program found the reference there."""
    best = {}
    for slug in sorted(links):
        for link in links[slug]:
            if link["from"][0] != slug:
                continue
            account = KINDS.index(link["kind"]) if "kind" in link else link["in"]
            for a in link["from"][1]:
                for b in link["to"][1]:
                    pair = ((slug, a), (link["to"][0], b))
                    if pair[0] != pair[1] and (pair not in best or weight(link) < best[pair][0]):
                        best[pair] = (weight(link), account)
    nodes = sorted({n for pair in best for n in pair}, key=lambda n: (n[0], natural(n[1])))
    number = {n: i for i, n in enumerate(nodes)}
    papers = sorted({slug for slug, _ in nodes})
    index = {slug: i for i, slug in enumerate(papers)}
    return dict(
        kinds=list(KINDS),
        papers=papers,
        nodes=[[index[slug], key, label(rows[slug][key]["fields"].get("location", "")), cut(rows[slug][key]["title"], 120)] for slug, key in nodes],
        edges=[[number[a], number[b], account] for (a, b), (_, account) in sorted(best.items(), key=lambda e: (number[e[0][0]], number[e[0][1]]))],
        # Each error with how it was tied to the claim, so that an unconfirmed match is never passed on as a fact.
        errors={str(number[n]): [[e["key"].split("/")[1], e["basis"]] for e in rows[n[0]][n[1]]["errors"]] for n in nodes if rows[n[0]][n[1]].get("errors")},
    )
