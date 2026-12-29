"""Put the reviewed answers of researchers into the record of each paper.

Anyone can take a task from the map of papers: read a part of a paper, say how one paper uses another, check a printed
argument, repair a result. When two reviewers accept the answer, the site publishes it as a record of its own. This
module places each of those records beside the claims it concerns. Every row it writes names the record it came from.
"""

from collections import defaultdict
from pathlib import Path
import re

import claim_record
from connections import label
from plain_tex import cut

TWO = "Two reviewers who did not see each other’s report accepted it."
OWN = "Both reports came from the author’s own assistants. Nobody else has reviewed it."
APPLIES = dict(theorem="proof", algorithm="proof", formula="proof calculation", number="calculation", table="calculation")
CARRIED = ("premises", "regime", "quantity", "definition", "units")


def line(text):
    return " ".join(str(text).split())


def pin(answer):
    return dict(id=answer["id"], revision=answer["revision"])


def reviewed(answer):
    return OWN if answer.get("own") else TWO


def done(answers, kind):
    """The accepted answers of one kind. A reason why a task cannot be done is not an answer."""
    return [a for a in answers if a["job"]["kind"] == kind and not a.get("gap")]


def spoken(result):
    """The name of a result. One that the paper gives no name goes by its record."""
    return "claim " + result if re.fullmatch(r"c\d+", result) else result


def names(job):
    """The ids of the claims an answer is about, such as c004."""
    return [c["record"] for c in job["inputs"].get("claims", [])]


# ---- Papers read in parts ----


def whole_papers(answers):
    """{version: [accepted parts in order]} for the papers whose every part was read from the same source and accepted."""
    parts = defaultdict(dict)
    for a in done(answers, "reading"):
        i = a["job"]["inputs"]
        parts[i["paper"], i["archive_sha256"], i["parts"]][i["part"]] = a
    return {paper: [found[n] for n in sorted(found)] for (paper, _, count), found in sorted(parts.items()) if set(found) == set(range(1, count + 1))}


def shorthands(answers):
    """{paper: the commands that it defines for itself} for each paper that was read on Atlas, as its tasks held them."""
    found = {}
    for version, parts in whole_papers(answers).items():
        own = {}
        for a in parts:
            own.update(a["job"]["inputs"].get("shorthands") or {})
        if own:
            found[claim_record.paper_slug(version)] = own
    return found


def phrase(name):
    """A name without a number, such as The core theorem, in the form it is compared in."""
    return re.sub(r"^(?:the|our) ", "", line(name).strip(" .").casefold())


def called(location):
    """What other claims can call the claim at this place: its numbered label, or its name where it has no number."""
    return claim_record.numbered(location) | {phrase(p) for p in re.split("[,;:]", location) if p.strip() and not re.search(r"\d", p)}


def rests_on(text, found):
    """The claims of this paper that a list such as Lemma 2; The core theorem names, and the names that no claim has."""
    claims, unknown = set(), []
    for name in filter(str.strip, text.split(";")):
        asked = claim_record.numbered(name) or {phrase(name)}
        claims |= {c for n in asked for c in found.get(n, [])}
        missing = sorted(n for n in asked if n not in found)
        if missing:
            unknown.append(line(name) if len(missing) == len(asked) else ", ".join(f"{kind.capitalize()} {number}" for kind, number in missing))
    return sorted(claims, key=claim_record.natural), unknown


def write_records(records, answers):
    """Write the accepted reading of each paper as record files, in the form Atlas's own reader writes.

    Returns {path under the repository: the answer it came from}. A paper that has a record already keeps it."""
    written = {}
    for version, parts in whole_papers(answers).items():
        folder = records / claim_record.paper_slug(version)
        if folder.exists():
            continue
        claims, at = [], defaultdict(list)
        for a in parts:
            for n, c in enumerate(a["job"]["answer"].get("claims", []), 1):
                claims.append((f"c{a['job']['inputs']['part'] * 100 + n}", a, n, c))
                for name in called(c["location"]):
                    at[name].append(claims[-1][0])
        for cid, a, n, c in claims:
            # A claim rests on what comes before it. A label can belong to several claims, and never to the claim itself.
            below, unknown = rests_on(c.get("rests_on", ""), at)
            fields = dict(id=cid, paper=version, location=c["location"], applies=APPLIES.get(c["kind"]), statement=c["statement"], comment=c.get("comment"),
                          **{k: c.get(k) for k in CARRIED}, depends_on=" ".join(f"{version}/claims/{k}" for k in below if k != cid), rests_on_unrecorded="; ".join(unknown))
            source = a["job"].get("found_in", {}).get(f"answer.claims[{n}].quote", "source.tex")
            path = folder / "claims" / (cid + ".txt")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("".join(f"{k}: {line(v)}\n" for k, v in fields.items() if v) + f"--- quote {line(source).replace(' ', '_')}\n{c['quote'].strip()}\n--- end quote\n", encoding="utf-8")
            written[path.relative_to(records.parents[1]).as_posix()] = a
        for a in parts:
            for n, g in enumerate(a["job"]["answer"].get("gaps", []), 1):
                path = folder / "results" / f"g{a['job']['inputs']['part'] * 100 + n}.txt"
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(f"id: {path.stem}\npaper: {version}\ntype: reading\nreason: {line(g['location'])}: {line(g['reason'])}\n", encoding="utf-8")
                written[path.relative_to(records.parents[1]).as_posix()] = a
    return written


# ---- Errors ----


def check(answer):
    return dict(kind="own_assistants" if answer.get("own") else "two_reviewers", detail="")


def entry(answer, record, paper, paper_title, result, **fields):
    return dict(id="J-" + record["revision"][:10], kind="error", paper=paper, paper_title=paper_title, result=result,
                consequences="", admitted=answer["day"], known="", told="No", records=[], checks=[check(answer)],
                review="own" if answer.get("own") else "confirmed", record=record, **fields)


def error(answer, paper_title, **fields):
    return entry(answer, pin(answer), answer["job"]["paper"], paper_title, spoken(answer["job"]["result"]), **fields)


# What a reported error says of its own standing. It changes with every review, and nobody disputes the error with it.
STANDING = ("checks", "review", "told", "authors reply")


# The fields that a record of a paper can have beside those of a reported error. A field that a record had and has no more keeps
# its name here, so that its words are not looked for in the field before it.
FIELDS = {k.replace("_", " ") for k in (*claim_record.ERROR, "id", "paper", "location", "statement", "comment", "premises", "regime", "applies", "quantity", "definition", "units", "depends_on",
                                        "supersedes", "support_digests", "reported_value", "reasoning", "validation", "source_span", "interpretation", "reason", "type", "rests_on_unrecorded")}


def stands(dispute, *records):
    """Whether the disputed words still stand in a record, set out in any of these ways.

    A page shows a record as its fields, each after its name, in an order of its own. So each line that was quoted is looked
    for without the name of its field, as whole words, and in the field that was quoted. The same words in another field are
    not what was disputed. A quotation can begin inside a field. `within` then holds the names before it, the nearest last."""
    held = [(name.replace("_", " "), line(": ".join(str(v[k]) for k in ("date", "why") if v.get(k)) if isinstance(v, dict) else v))
            for r in records for name, field in r.items() for v in (field if isinstance(field, list) else [field])]
    names_of = FIELDS | {name for name, _ in held}

    def holds(field, said):
        # 10 is neither 10 000 nor 10 %.
        whole = re.compile(r"(?<!\S)[(\[“\"]*" + re.escape(said) + (r"(?!\s(?:\d{3}(?!\d)|\\?%))" if said[-1:].isdigit() else "") + r"[.,;:?)\]”\"]*(?!\S)")
        return any(field in (None, name) and whole.search(h) for name, h in held)

    # A paragraph inside a field can begin like the name of a field, as where a report quotes the record of a claim.
    before = [n for n in dispute.get("within", []) if n in names_of]
    while len(before) > 1 and any(holds(n, before[-1] + ":") for n in before[:-1]):
        before.pop()
    field, first, found = before[-1] if before else None, True, []
    for said in map(line, dispute["quote"].splitlines()):
        name, colon, rest = said.partition(":")
        # The page sets the fields apart by an empty line. A line of the text itself can look like the name of a field.
        if first and colon and name in names_of and (not rest or rest[0] == " ") and not (field not in (None, *STANDING) and holds(field, said)):
            field, said = name, rest.strip()
        if said and field not in STANDING:
            found.append(holds(field, said))
        first = not said and not (colon and name in names_of)
    return bool(found) and all(found)


def stands_in(claim, dispute):
    """Whether the words that this dispute or report quotes still stand in the claim. Its file is the same, or it holds them."""
    if not claim:
        return False
    fields, node = claim["row"].get("fields", {}), claim["node"]
    kept, remark = claim_record.split_comment(node.get("statement") or "", Path(node["file"]).read_text(encoding="utf-8", errors="replace"))
    return dispute.get("version") in {claim["row"].get("blob"), claim["row"].get("record", {}).get("revision")} - {None} or stands(dispute, fields, node, dict(statement=kept, comment=remark))


def reported(reports, claim_of, version_of, title_of):
    """The errors in papers that reviewers confirmed on the ordinary form: (error, claim ids)."""
    for r in reports:
        version, claim = version_of(r["paper"]), claim_of(r["paper"] + "/" + r["key"])
        if r.get("fallen") or not version:
            continue
        # A record that has other words now, under the same number, is not the one that the reviewers judged.
        own = r["key"].split("/")[1]
        tied = [own] if claim and (claim["node"]["id"] != own or stands_in(claim, r)) else []
        yield entry(r, r["record"], version, title_of(version), label(r["place"]) or cut(r["place"], 80), severity="proof gap only" if r["effect"] == "proof" else "result", outcome="" if r["effect"] == "proof" else r["effect"],
                    headline=r["title"], paper_says=f"Atlas’s record of the paper, at the disputed words: “{r['quote']}”", truth=r["finding"], how_shown=r["argument"]), tied


def found_wrong(answers, title_of):
    """The errors that accepted answers established: (error, claim ids, details)."""
    for a in done(answers, "argument"):
        job, answer = a["job"], a["job"]["answer"]
        if answer["verdict"] != "fails":
            continue
        f, result = answer["failure"], spoken(job["result"])
        yield error(
            a, title_of(job["paper"]),
            severity="result" if f["result"] == "false" else "proof gap only", outcome="fails" if f["result"] == "false" else "",
            headline={"false": f"{result[0].upper() + result[1:]} is false as printed. A step of its proof fails, and a case breaks the result.",
                      "true": f"A step of the printed proof of {result} fails. The result holds for another reason.",
                      "open": f"A step of the printed proof of {result} fails. Nobody has shown whether the result holds."}[f["result"]],
            paper_says=f["quote"], truth=f["why"], how_shown=f["case"],
        ), names(job), dict(fails_at=f"“{f['quote']}”\n\n{f['why']}\n\n{f['case']}", **({"corrected_statement": answer["corrected"]} if answer.get("corrected") else {}))
    for a in done(answers, "still"):
        job, answer = a["job"], a["job"]["answer"]
        if answer["verdict"] not in ("falls", "stands in part"):
            continue
        cause = job["inputs"]["error"]
        origin, result = spoken(cause["result"]), spoken(job["result"])
        origin += ("" if claim_record.paper_slug(cause["paper"]) == claim_record.paper_slug(job["paper"]) else " of " + cause["paper"])
        part = answer["verdict"] == "stands in part"
        broken = part or bool(answer.get("case"))
        yield error(
            a, title_of(job["paper"]),
            severity="result" if broken else "proof gap only", outcome="condition" if part else "fails" if broken else "",
            headline=f"{result[0].upper() + result[1:]} " + ("holds only in part" if part else "is false as printed" if broken else "has lost its proof") + f". It rests on {origin}, in which an error is {'confirmed' if cause.get('review') in ('confirmed', 'own') else 'reported'}.",
            paper_says=" ".join(c["says"] for c in job["inputs"]["claims"][:4] if c.get("says")) or answer["quote"],
            truth=f"{answer['because']} It uses {origin} at these words: “{answer['quote']}”", how_shown=answer.get("case") or "The argument was followed with the corrected step in place.",
        ), names(job), dict(fails_at=f"“{answer['quote']}”\n\n{answer['because']}", **({"corrected_statement": answer["left"]} if answer.get("left") else {}))


    for a in done(answers, "number"):
        job, answer = a["job"], a["job"]["answer"]
        if answer["verdict"] != "does not follow":
            continue
        unit = "" if answer["unit"] == "1" else " " + answer["unit"]
        yield {**error(
            a, title_of(job["paper"]), severity="number",
            headline=f"The paper prints {answer['printed']}{unit} for {answer['quantity']}. Its own inputs give {answer['computed']}{unit}.",
            paper_says=answer["quote"], truth=f"Best supported reason: {answer['cause']}. {answer['because']}", how_shown=f"Atlas ran a program on the paper’s inputs. {answer['inputs']}",
        ), "result": label(job["result"]) or job["result"][:80]}, names(job), {}


def found_false(accepted, kind):
    """What two reviewers found to be wrong in Atlas's own records of one kind: {its number: the faults}. Those from
    independent reviewers come first, the newest before the others."""
    found = defaultdict(list)
    for r in reversed(sorted(accepted["refuted"], key=lambda r: (not r.get("own"), r["day"]))):
        if r["job"].startswith(kind + ":"):
            found[r["job"].split(":")[-1]].append(r)
    return found


def set_aside(r):
    print(f"An accepted dispute changed nothing, because the words it quotes have changed since: {r['job']}, {r['record']['revision'][:10]}", flush=True)


def examined(rows, slug, accepted, claim_of):
    """Mark the claims that were drawn at random, or named in a report, with what two reviewers made of the record itself."""
    for a in done(accepted["answers"], "claim"):
        if claim_record.paper_slug(a["job"]["paper"]) == slug and (row := rows.get("claims/" + a["job"]["id"].split(":")[-1])):
            row["examined"] = dict(record=pin(a), day=a["day"], **({"own": True} if a.get("own") else {}))
    for r in sorted(accepted["refuted"], key=lambda r: (not r.get("own"), r["day"])):
        kind, paper, *rest = r["job"].split(":")
        if kind != "claim" or claim_record.paper_slug(paper) != slug or not (row := rows.get("claims/" + rest[0])) or row["fields"].get("withdrawal"):
            continue
        if "quote" in r and not stands_in(claim_of(f"{slug}/claims/{rest[0]}"), r):
            set_aside(r)
        else:
            row["misread"] = dict(record=r["record"], day=r["day"], reasons=r["reasons"], **({"own": True} if r.get("own") else {}))


def ruled(accepted):
    """What reviewers decided about each use that a reader of Atlas named: {its number: the record, or None if it is wrong}."""
    return {a["job"]["id"].split(":")[-1]: dict(record=pin(a), own=bool(a.get("own"))) for a in done(accepted["answers"], "link")} | dict.fromkeys(found_false(accepted, "link"))


def apply_reviews(errors, accepted, title_of, claim_of, version_of):
    """The reported errors as the reviews leave them.

    Returns the list the site shows, the reviews by error id, the claims each reviewed error concerns and the worked
    parts that an accepted answer gave. A refuted report stays on its paper, and leaves the list."""
    answers, refuted = accepted["answers"], found_false(accepted, "error")
    disputed = {job.split(":", 1)[1] for job, _ in accepted["disputed"] if job.startswith("error:")}
    confirmed = {a["job"]["inputs"]["error"]["id"]: a for a in done(answers, "error")}
    out, tied, worked = [], {}, {}

    def outvoted(e, r):
        """Whether two independent reviewers confirmed what only the assistants of one person took back."""
        return bool(r.get("own")) and e.get("review") == "confirmed"

    def judged(e):
        """An error as a dispute of it leaves it. One that somebody sent on the form counts while the disputed words stand, after a confirmation too."""
        for r in refuted.get(e["id"], []):
            if "quote" not in r and e["id"] in confirmed or outvoted(e, r):
                continue
            if "quote" not in r or stands(r, {k: e[k] for k in claim_record.ERROR if e.get(k)}):
                break
            set_aside(r)
        else:
            return e
        by = "Two assistants of the person who disputed this report found it wrong, and nobody else has reviewed the dispute. " if r.get("own") else "Two reviewers found that this report is wrong. "
        return {**e, "review": "refuted", "record": r["record"], "day": r["day"], "withdrawal": by + r["reasons"][0]}

    for e in errors:
        a = confirmed.get(e["id"])
        if a:
            e = {**e, "review": "own" if a.get("own") else "confirmed", "record": pin(a), "checks": [*e.get("checks", []), check(a)]}
            tied[e["id"]] = names(a["job"])
        elif e["id"] in disputed:
            e = {**e, "review": "disputed"}
        out.append(dict(judged(e)))
    for e, claims, detail in found_wrong(answers, title_of):
        out.append(judged(e))
        tied[e["id"]], worked[e["id"]] = claims, detail
    sent = accepted.get("reports", [])
    for e, claims in reported(sent, claim_of, version_of, title_of):
        out.append(judged(e))
        tied[e["id"]] = claims
    # A report takes the place of the one it corrects, and of all that this one had replaced, also when it has fallen itself.
    before, listed = {"J-" + r["record"]["revision"][:10]: r.get("replaces") for r in sent}, {e["id"]: e for e in out}
    for new in reversed(out):
        old, seen = not new.get("withdrawal") and before.get(new["id"]), {new["id"]}
        while old and old not in seen:
            seen.add(old)
            e = listed.get(old)
            if e and not e.get("withdrawal") and not outvoted(e, {"own": new["review"] == "own"}):
                e.update(day=new["admitted"], withdrawal=f"A corrected report, {new['id']}, has taken its place: {new['headline']}")
            old = before.get(old)
    for e in out:
        letter = accepted["letters"].get(e["id"])
        if letter:
            e.update(told=letter["told"], **({"authors_reply": letter["reply"]} if letter.get("reply") else {}))
    for a in done(answers, "repair"):
        answer = a["job"]["answer"]
        for e in a["job"]["inputs"]["errors"]:
            worked.setdefault(e["id"], {}).update(
                corrected_statement=answer["statement"], correction_quality=answer["quality"], corrected_in=pin(a), corrected_on=a["day"],
                correction_check=f"What differs from the printed statement: {answer['changed']}\n\nWhy it holds: {answer['argument']}\n\nCases tried: {answer['cases']}\n\n{reviewed(a)}",
            )
    for a in done(answers, "reach"):
        worked.setdefault(a["job"]["inputs"]["error"]["id"], {}).update(
            reach=[{k: w[k] for k in ("source", "title", "place", "uses", "affected", "why")} for w in a["job"]["answer"].get("works", [])], reach_in=pin(a), reach_on=a["day"])
    return out, tied, worked


# ---- Checks beside the claims ----

OUTCOMES = {
    ("argument", "follows"): ("calc", "Every step of the printed argument follows"),
    ("argument", "fails"): ("error", "A step of the printed argument fails"),
    ("still", "stands"): ("calc", "Still stands"),
    ("still", "not used"): ("calc", "Does not use the faulty result"),
    ("still", "stands in part"): ("error", "Stands only in part"),
    ("still", "falls"): ("error", "Does not stand as printed"),
    ("number", "follows"): ("calc", "The printed number follows from the paper’s inputs"),
    ("number", "holds as a bound"): ("calc", "The printed value is a bound, and it holds"),
    ("number", "does not follow"): ("error", "The printed number does not follow from the paper’s inputs"),
}
KINDS = dict(argument="argument", still="survival", number="recomputed")


def check_row(answer):
    job = answer["job"]
    kind, result = job["kind"], spoken(job.get("result", ""))
    about = f"{result} after the error in {spoken(job['inputs']['error']['result'])}" if kind == "still" else f"the number printed in {result}" if kind == "number" else f"the printed argument for {result}"
    if answer.get("gap"):
        gap = answer["gap"]
        evidence = " ".join(line(" ".join(v) if isinstance(v, list) else v) for v in gap["evidence"].values())
        shown = "gap", ["gap", "Could not check"], f"Why {about} could not be checked", dict(reason=f"{gap['reason']}. {evidence}", note=f"What would help: {gap['follow_up']}. {reviewed(answer)}")
    else:
        a = job["answer"]
        if kind == "number":
            about = f"{a['quantity']}: {a['computed']} computed, {a['printed']} printed"
        finding = "\n\n".join(f"{n}. {s['says']} {s['check']}" for n, s in enumerate(a["steps"], 1)) if kind == "argument" else a["because"] if a.get("because") else "The program’s value agrees with the printed one."
        shown = KINDS[kind], list(OUTCOMES[kind, a["verdict"]]), about[0].upper() + about[1:], dict(finding=finding, note=reviewed(answer))
    row_kind, status, title, fields = shown
    return dict(key="checks/" + answer["revision"][:10], kind=row_kind, title=cut(title, 230), fields=dict(title=title, claim=" ".join(names(job)), **fields), status=status, record=pin(answer),
                **({"why": answer["gap"]["why"]} if answer.get("gap") else {}))


def place(rows, record, slug, answers):
    """Add each accepted check of one paper's results to its rows, and note it in the history of the claims."""
    prefix = slug + "/claims/"
    for a in answers:
        job = a["job"]
        if job["kind"] not in KINDS and not (a.get("gap") and job["kind"] == "repair") or claim_record.paper_slug(job["paper"]) != slug:
            continue
        now = [record.current(prefix + c) if c.startswith("c") else prefix + c for c in names(job)]
        keys = [k.split("/", 1)[1] for k in dict.fromkeys(now) if k and k.split("/", 1)[1] in rows]
        if not keys:
            continue
        row = check_row(a)
        row["fields"]["claim"] = " ".join(k.split("/")[1] for k in keys)
        rows[row["key"]] = row
        for k in keys:
            rows[k]["history"] = claim_record.in_order([*rows[k].get("history", []), {"date": a["day"], "event": "checked", "key": row["key"]}])
            if job["kind"] == "still" and not a.get("gap"):
                rows[k].setdefault("survives", []).append(dict(error=job["inputs"]["error"]["id"], verdict=job["answer"]["verdict"], key=row["key"], **({"left": job["answer"]["left"]} if job["answer"].get("left") else {}), **({"own": True} if a.get("own") else {})))


# ---- Connections ----


def links(answers):
    """One entry for each pair of papers that reviewers settled: every passage it covered, and the uses they confirmed."""
    for a in done(answers, "connection"):
        job = a["job"]
        listed = {p["n"]: p["words"] for p in job["inputs"]["passages"]}
        yield dict(
            pair=(claim_record.paper_slug(job["paper"]), claim_record.paper_slug(job["other"])), passages=set(listed.values()), record=pin(a), own=bool(a.get("own")),
            uses=[dict(kind=u["kind"], claims=[k.split("/")[1] for k in u.get("from", [])], targets=[k.split("/")[1] for k in u.get("to", [])], place=u.get("to_result"), at=u.get("from_result"),
                       how=u["how"], mismatch=u.get("mismatch"), quote=u.get("quote"), words=next((listed[n] for n in u.get("passages", []) if n in listed), None)) for u in job["answer"]["uses"]],
        )
