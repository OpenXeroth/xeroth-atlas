"""List the work that is open on the map of papers, with how much rests on each piece.

Five kinds of work come from what the map lacks: a connection that nobody has read, a printed argument that other results
rest on, a result that relied on an error, a false result without a corrected statement, and a paper that many held
papers cite. A sixth list names the reported errors that no reviewer has judged. The site hands these out as tasks.

Some gaps are too large for one task. `raised` lists the questions behind them, for the missions.
"""

from collections import defaultdict
import csv
import re

from claim_record import clauses, natural, paper_slug, sentences
from connections import KINDS, label

ARGUED = ("Theorem", "Lemma", "Proposition", "Corollary")
NAMED = (*ARGUED, "Conjecture", "Definition", "Assumption", "Algorithm", "Remark", "Example", "Table", "Equation")
# An error with one of these concerns a result itself. A failed proof or a misprint leaves the result standing.
WRONG = ("headline result", "main result", "result", "secondary result", "ambiguity / missing condition")
GRADES = {s: i for i, s in enumerate((*WRONG, "proof gap only", "number", "misprint"))}
CERTAIN = ("reviewed", "read", "named")


def standing(e):
    """What an error does to its result: 2 the result fails, says nothing, or has not been graded; 1 it leaves out a condition or contains
    a slip; 0 the error leaves the result alone."""
    if e.get("severity") not in WRONG or e.get("outcome") == "proof":
        return 0
    return 1 if e.get("outcome") in ("condition", "slip") or e["severity"] == WRONG[-1] else 2


# A rule that a program could have copied from a paper.
RULE = re.compile(r"\b(?:algorithms?|procedures?|pseudo-?code|estimators?|update rules?|step sizes?|learning rates?|test statistics?|p-values?|e-values?|thresholds?|(?:confidence|prediction) (?:intervals?|sets?|sequences?|regions?)|filters?|recursions?|quadratures?|discreti[sz]ations?|optimi[sz]ers?|software|library|implementations?|code)\b", re.I)
PRINTED = ("Algorithm", "Equation", "Table")
IID = r"(?:i\.?\s?i\.?\s?d\b\.?|independent(?: and)? identically distributed)"
SEEN = r"(?:observations?|samples?|examples?|data(?:sets?)?|pairs?|p-?values?|e-?values?|measurements?|errors?|noise|residuals?|curves|labels?|trials?|streams?|records?|rewards?|scores?|outcomes?|runs)"
NOT_SUB = r"(?<!sub-)(?<!sub)"
# Conditions that data, noise, instruments and materials meet only nearly. Each rule names what has to meet the condition,
# because the same words also describe a kernel, an inequality, a definition or a step of a proof.
IDEAL = dict(
    exact=r"\bnoise-?(?:free|less)\b(?! (?:law|data|points?|subspace|update))|\bexact (?:measurements?|observations?|data|expectations|minimi[sz]ers|gradients?|knowledge)\b|\b(?:no|without|zero) (?:measurement |additive |observation )?(?:noise|absorption|dissipation|losses|drift)\b|\blossless\b|"
          r"\bknown (?:noise )?(?:c\.?d\.?f|variances?|covariances?|densit\w+|propensit\w+|transition\w*|dynamics|positions?|velocit\w+|geometry|likelihood ratios?)\b|\bmeasured exactly\b",
    uniform=r"\b(?:stationary|(?:time-)?homogeneous|isotropic|laterally invariant)(?:,? [\w-]+){0,2} (?:environment|medium|media|layers?|half-?space|background|field|noise|process(?:es)?|targets?(?!-)|scene|clutter|turbulence|transitions?|Markov(?! chains with)|system|MDPs?|model|scatterers?)\b|"
            r"\b(?:medium|fluctuations|noise|environment|process|scatterers|media|clutter|field)(?: (?:is|are|be))? (?:statistically )?(?:homogeneous|isotropic|stationary)\b|\b(?:identical|equal) (?:gains?|noise (?:variances?|levels?)|sensors?|antennas?|detectors?)\b",
    independent=rf"(?:\b{SEEN}|\b[A-Z]_\S+|\([A-Z]_\w+, ?[A-Z]_\w+\)|\)}})(?:[ ,]+[\w'-]+){{0,2}} {IID}|\b{IID}(?: [\w'-]+){{0,3}} {SEEN}\b|(?<!linearly )(?<![\w]-)\bindependent (?:[\w-]+ )?{SEEN}\b|"
                rf"\b(?:{SEEN}|[A-Z]_\S+)(?: (?:is|are|be|mutually|conditionally|jointly))* independent\b(?! of| from| samples| given)",
    gaussian=rf"{NOT_SUB}\bGaussian (?:white )?(?:noise|errors?|data|observations?|measurements?|mean(?! boundar)|behaviou?r|world|likelihood|speckle|clutter|scattering|null|residuals?|innovations?|disturbances?|{IID})|"
             rf"\b(?:noise|errors?|data|observations?|residuals?|increments|latents?|fields?)(?: (?:is|are|be))?(?: [\w-]+){{0,3}} {NOT_SUB}Gaussian\b(?! (?:kernel|inequality))|\bnormally distributed\b|{NOT_SUB}\b(?:jointly|multivariate|circular complex|complex circular) Gaussian\b|\b[a-zA-Z]\w*(?:\([^)]*\))? ?~ ?N\(",
    infinite=r"\binfinite(?:ly)? (?:many (?:samples?|points|data|negatives?|observations?)|wide|width|samples?|data|depth|half-?space|aperture|bandwidth)\b",
    linear=r"\blinear (?:models?|responses?|systems?|dynamics|measurements?|media|elasticity|sensors?)\b(?! class)",
)
IDEAL = {k: re.compile(v, re.I) for k, v in IDEAL.items()}
# What a method draws or adds for itself is as exact as it chooses, and what a condition denies is not needed.
CHOSEN = re.compile(r"\b(?:unif(?:orm)?s?\b|ties|knockoffs?|permutations?|masks?|random signs|sensors at|landmarks|synthetic|null datasets|known null|privacy|augmentations?|proposal|quadrature|Monte Carlo|initiali[sz]ation|bootstrap|spacings|Brownian|"
                    r"neighbou?ring|trained on|covariates|Bayes alternative)|\b(?:no|without|needs? no|not need|not require|does not|not explicitly) (?:\w+ ){0,3}(?:independen\w+|identical|stationar\w+|Gaussian\w*)|of generality|quoted from|canonical Gaussian", re.I)


def asked(kind, premises):
    """The conditions of a claim that ask for something ideal of this kind, in the record's own words."""
    out = []
    for c in dict.fromkeys(c for s in sentences(premises) for c in clauses(s)):
        found = None if CHOSEN.search(c) else IDEAL[kind].search(c)
        if found:
            at = max(0, found.start() - 150) if len(c) > 300 else 0
            out.append(("…" if at else "") + c[at:at + 300] + ("…" if len(c) > at + 300 else ""))
    return out


def table(path):
    if not path.is_file():
        return []
    with path.open(newline="", encoding="utf-8") as stream:
        return list(csv.DictReader(stream, delimiter="\t", quoting=csv.QUOTE_NONE))


def carried(edge):
    """Whether an error in the second result reaches the first. The use of a definition does not carry it."""
    return edge[2] in (KINDS.index("requires"), "proof")


def resting(graph):
    """How many recorded claims rest on each claim, directly or through others."""
    first, further = defaultdict(set), defaultdict(set)
    for edge in graph["edges"]:
        if carried(edge) or edge[2] == KINDS.index("definition"):
            first[edge[1]].add(edge[0])
        if edge[2] == KINDS.index("requires"):
            further[edge[1]].add(edge[0])
    out = {}
    for n in first:
        seen, layer = set(first[n]), set(first[n])
        while layer:
            layer = {m for k in layer for m in further.get(k, ())} - seen - {n}
            seen |= layer
        out[n] = len(seen - {n})
    return out


def raised(rows, versions, weights, claims, repair, still, errors):
    """The questions that the map raises and no single task answers, the most depended on first.

    open        the authors of a paper ask a question that they leave open: what is the answer?
    stands      an error is reported in a result and several others rest on it: which of them still hold?
    software    an error is reported in a published rule: has it reached the software that people use?
    departure   the recorded conditions of results ask for something that is met only nearly: what does a small departure cost?
    strongest   a theorem fails as printed: what is the strongest true version?"""
    of = {e["id"]: e for e in errors if e.get("kind") == "error" and paper_slug(e.get("paper")) in versions}
    confirmed = lambda e: int(of[e].get("review") in ("confirmed", "own"))
    place = lambda e: [versions[paper_slug(of[e]["paper"])], label(of[e].get("result", "")) or of[e].get("result", "")[:80]]
    # Two errors can be reported in one result, so the error decides last.
    order = lambda q: (-q["confirmed"], -q["weight"], q["paper"], natural(q["result"]), q.get("error", ""))
    reached, at, needs = defaultdict(set), defaultdict(set), defaultdict(list)
    for version, result, e, *_ in still:
        reached[e].add((version, result))
    for (slug, result), keys in claims.items():
        found = {l["key"].split("/")[1] for k in keys for l in rows[slug][k].get("errors", []) if l["basis"] in CERTAIN}
        for e in found:
            at[e].add((slug, result))
        if weights[slug, result] and result.startswith(ARGUED) and not found:
            for kind in IDEAL:
                said = list(dict.fromkeys(c for k in sorted(keys, key=natural) for c in asked(kind, rows[slug][k]["fields"].get("premises", ""))))
                if said:
                    needs[slug, kind].append([result, weights[slug, result], said[:2]])
    used = lambda e: max((weights[r] for r in at[e]), default=0)
    stands = [dict(error=e, paper=place(e)[0], result=place(e)[1], rests=[list(r) for r in sorted(on, key=lambda r: (r[0], natural(r[1])))], weight=len(on), confirmed=confirmed(e))
              for e, on in reached.items() if e in of and len(on) > 1 and of[e].get("outcome") != "slip"]
    software = [dict(error=e, paper=place(e)[0], result=place(e)[1], weight=used(e), confirmed=confirmed(e)) for e in of
                if standing(of[e]) and (place(e)[1].startswith(PRINTED) or RULE.search(" ".join(str(of[e].get(k) or "") for k in ("result", "headline", "paper_says"))))]
    departure = [dict(condition=kind, paper=versions[slug], needed=sorted(on, key=lambda r: (-r[1], natural(r[0])))[:12], of=len(on), weight=sum(n for _, n, _ in on), confirmed=0) for (slug, kind), on in needs.items()]
    strongest = [dict(paper=version, result=result, errors=sorted(e for e, on in at.items() if e in of and (paper_slug(version), result) in on and standing(of[e]) == 2), weight=n, confirmed=int(bool(sure and sure[0])))
                 for version, result, n, *sure in repair if result.startswith(ARGUED)]
    strongest = [q for q in strongest if q["errors"]]
    asked_by = [dict(paper=versions[slug], record=key.split("/")[1], asks=r["fields"]["statement"], place=r["fields"].get("location", ""), weight=0, confirmed=0) for slug in versions for key, r in rows[slug].items()
                if r["kind"] == "open question" and not r["fields"].get("answer") and not r["fields"].get("withdrawal")]
    # Each kind of condition gets its turn. Otherwise one that every statistics paper states would come first every time.
    turns = [sorted((q for q in departure if q["condition"] == kind), key=lambda q: (-q["weight"], q["paper"])) for kind in IDEAL]
    return dict(open=sorted(asked_by, key=lambda q: (q["paper"], q["record"])), stands=sorted(stands, key=order), software=sorted(software, key=lambda q: (-q["confirmed"], not q["result"].startswith(PRINTED), *order(q))),
                departure=[kind[n] for n in range(max(map(len, turns), default=0)) for kind in turns if n < len(kind)], strongest=sorted(strongest, key=order))

def open_work(groups, rows, links, graph, errors, queue, wanted, answers):
    """{kind of task: its open entries, the most depended on first}. Each entry starts with the exact papers it names."""
    versions = {slug: g["paper_version"] for slug, g in groups.items() if g.get("paper_version")}
    weight = resting(graph)
    nodes = [(graph["papers"][p], key) for p, key, _, _ in graph["nodes"]]
    ties = {e["id"]: e for e in errors}

    def name(slug, key):
        """How a task names a result: as the paper prints it, or by its record where the paper gives it no number."""
        printed = label(rows[slug][key]["fields"].get("location", ""))
        return printed if printed.startswith(NAMED) else key.split("/")[1]

    def faults(slug, key):
        """The errors known to concern a claim itself, and not only its proof or its print."""
        return [l["key"].split("/")[1] for l in rows[slug][key].get("errors", []) if l["basis"] in CERTAIN and standing(rows[slug][l["key"]]["fields"])]

    finished = {(a["job"]["kind"], paper_slug(a["job"].get("paper", "")), a["job"].get("result"), a["job"]["inputs"].get("error", {}).get("id")) for a in answers if not a.get("gap")}
    weights, claims = defaultdict(int), defaultdict(set)
    for n, (slug, key) in enumerate(nodes):
        # A result whose every record was withdrawn, or replaced by a note of what is missing, cannot be checked before somebody records it again.
        if slug in versions and rows[slug][key]["kind"] == "claim" and not rows[slug][key]["fields"].get("withdrawal"):
            weights[slug, name(slug, key)] = max(weights[slug, name(slug, key)], weight.get(n, 0))
            claims[slug, name(slug, key)].add(key)
    for slug in versions:
        for key, r in rows[slug].items():
            if r["kind"] == "claim" and r.get("errors") and not r["fields"].get("withdrawal") and not r.get("part_of"):
                claims[slug, name(slug, key)].add(key)

    connection, begun = defaultdict(lambda: [0, 0, 0]), set()
    for slug in links:
        for l in links[slug]:
            a, b = l["from"][0], l["to"][0]
            if l["state"] in ("read", "reviewed"):
                begun.add((a, b))
            if l["state"] == "found" and l.get("words") and a == slug and a != b and a in versions and b in versions:
                count = connection[a, b]
                count[0] += l["in"] in ("proof", "statement")
                count[1] += bool(l["to"][1])
                count[2] += 1
    faulty = {slug for slug in versions if any(faults(slug, k) for k, r in rows[slug].items() if r["kind"] == "claim")}

    def marks(errors):
        """Whether reviewers confirmed one of these errors, and whether none of them is more than a missing condition or a slip."""
        confirmed, minor = any(ties[e].get("review") == "confirmed" for e in errors), max(standing(ties[e]) for e in errors) < 2
        return [int(confirmed), 1] if minor else [1] if confirmed else []

    argument, repair, still = [], [], []
    for (slug, result), keys in claims.items():
        n = weights[slug, result]
        wrong = sorted({e for k in keys for e in faults(slug, k)})
        reported = any(l["basis"] in CERTAIN for k in keys for l in rows[slug][k].get("errors", []))
        if n and result.startswith(ARGUED) and not reported and ("argument", slug, result, None) not in finished:
            argument.append([versions[slug], result, n])
        if wrong and not all(rows[slug]["errors/" + e].get("detail", {}).get("corrected_statement") for e in wrong):
            repair.append([versions[slug], result, n, *marks(wrong)])
    known = defaultdict(set, {(slug, result): {e for k in keys for e in faults(slug, k)} for (slug, result), keys in claims.items()})
    relied = set()
    for a, b, how in graph["edges"]:
        (slug, key), (other, below) = nodes[a], nodes[b]
        if carried((a, b, how)) and (slug, name(slug, key)) in claims and other in versions and (slug, name(slug, key)) != (other, name(other, below)):
            relied |= {(slug, name(slug, key), e) for e in known[other, name(other, below)]}
    for slug, result, e in relied:
        if ("still", slug, result, e) not in finished and e not in known[slug, result]:
            still.append([versions[slug], result, e, weights[slug, result] + 1, *marks([e])])

    missing, number = [], []
    searched = {paper_slug(a["job"]["paper"]) for a in answers if a["job"]["kind"] == "missing" and not a.get("gap")}
    computed = {a["job"]["id"] for a in answers if a["job"]["kind"] == "number" and not a.get("gap")}
    at = {(slug, key): n for n, (slug, key) in enumerate(nodes)}
    for slug, version in versions.items():
        if groups[slug].get("left_out") and slug not in searched:
            missing.append([version, groups[slug]["left_out"]])
        for key, r in rows[slug].items():
            if r["kind"] != "claim" or r["fields"].get("withdrawal"):
                continue
            used = weight.get(at.get((slug, r.get("part_of") or key)), 0)
            place = label(r["fields"].get("location", "")) or key.split("/")[1]
            for n, m in enumerate(r.get("misses", []), 1):
                if f"number:{version}:{key.split('/')[1]}:{n}" not in computed:
                    number.append([version, key.split("/")[1], n, used, f"{m['name']} in {place}"])
        for r in rows[slug].values():
            if r.get("found") and "proof" not in r["fields"].get("type", ""):
                for c in re.split(r"[,\s]+", r["fields"].get("claim", "")):
                    if "claims/" + c in rows[slug] and f"number:{version}:{c}" not in computed:
                        number.append([version, c, 0, 1, label(rows[slug]["claims/" + c]["fields"].get("location", "")) or c])

    # A confirmed error that makes a result wrong can reach works that Atlas does not hold.
    reach = [[e["id"], versions[paper_slug(e["paper"])], label(e.get("result", "")) or e.get("result", "")[:80], max((weights[paper_slug(e["paper"]), name(paper_slug(e["paper"]), c["key"])] for c in rows[paper_slug(e["paper"])]["errors/" + e["id"]]["claims"]), default=0)]
             for e in errors if e.get("review") in ("confirmed", "own") and standing(e) and paper_slug(e.get("paper")) in versions and ("reach", paper_slug(e["paper"]), e.get("result"), e["id"]) not in finished]
    affected = {}
    for a in answers:
        if a["job"]["kind"] == "reach" and not a.get("gap"):
            for w in a["job"]["answer"].get("works", []):
                found = re.fullmatch(r"https://arxiv\.org/(?:abs|pdf|src|html)/(.+?)(?:\.pdf)?", w["source"])
                if found and w["affected"] != "no":
                    affected[re.sub(r"v\d+$", "", found[1])] = w["title"]

    cited = {r["paper"]: r for r in wanted}
    asked = [r["paper"] for r in queue if r["state"] in ("queued", "rerun")]
    reading = [[p, cited.get(p, {}).get("category", ""), int(cited.get(p, {}).get("cited_by") or 0), cited.get(p, {}).get("title", "") or affected.get(p, ""), *([1] if p in affected else [])]
               for p in dict.fromkeys((*affected, *cited, *asked)) if paper_slug(p) not in rows and re.fullmatch(r"(?:[a-z.-]+(?:\.[A-Z]{2})?/\d{7}|\d{4}\.\d{4,5})(?:v\d+)?", p.replace("_", "/"))]
    readings = lambda e: sum(c.get("kind") != "rerun_calculation" for c in e.get("checks", []))
    waiting = [e for e in errors if e.get("kind") == "error" and not e.get("review") and paper_slug(e.get("paper")) in versions and "errors/" + e["id"] in rows[paper_slug(e["paper"])]]
    order = lambda entry: (-entry[2], entry[0], natural(str(entry[1])))
    return dict(
        # What a wrong result reaches is asked first, then what stands in a proof or a statement, then what names a result.
        # Pairs that somebody has already compared come last, for the passages that were left.
        connection=sorted(([versions[a], versions[b], min(c[2], 9) if (a, b) in begun else 10 + 10000 * (b in faulty) + 100 * min(c[0], 99) + 10 * min(c[1], 9) + min(c[2], 9)]
                           for (a, b), c in connection.items()), key=order),
        argument=sorted(argument, key=order),
        # What needs only a condition or a corrected symbol comes after what fails.
        still=sorted(still, key=lambda e: (len(e) > 5, -e[3], e[0], natural(e[1]), e[2])),
        repair=sorted(repair, key=lambda e: (len(e) > 4, *order(e))),
        reach=sorted(reach, key=lambda e: (-e[3], e[0])),
        missing=sorted(missing, key=lambda e: (-e[1], e[0])),
        number=sorted(number, key=lambda e: (-e[3], e[0], natural(e[1]), e[2])),
        reading=sorted(reading, key=lambda e: (-len(e), -e[2], e[0])),
        # What a reader named and nobody has judged. A use that a proof needs comes first, then the more depended on.
        link=sorted(([versions[slug], l["id"], (1000 if l["kind"] == "requires" else 0) + max((weight.get(at.get((slug, k)), 0) for k in l["from"][1]), default=0)]
                     for slug in versions for l in links.get(slug, []) if l["state"] == "read" and l.get("id") and l["from"][0] == slug), key=order),
        error=[[e["id"], readings(e)] for e in sorted(waiting, key=lambda e: (GRADES.get(e.get("severity"), 9), readings(e), e["id"]))],
        questions=raised(rows, versions, weights, claims, repair, still, errors),
    )
