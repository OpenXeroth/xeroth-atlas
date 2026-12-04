"""Re-run frozen Atlas catalogue queries without the live search service."""
import json
from pathlib import Path

from .records import canonical, digest

PACK=json.loads((Path(__file__).resolve().parents[1]/"schemas/prior-work-pack-v1.json").read_bytes())


def verify_search(db, result, round_, manifest):
    study=result["prior_work"]
    queries=study["queries"]
    modern_order = study.get("term_order") == "sqlite_ascii_codepoint"
    translation = str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")
    def term(text):
        return text.translate(translation) if modern_order else text.lower()

    body={k:v for k,v in study.items() if k!="sha256"}
    if (study["pack_sha256"]!=digest(canonical(PACK)) or study["sha256"]!=digest(canonical(body))
            or manifest.get("prior_work_sha256")!=study["sha256"] or not 2<=len(queries)<=6
            or len({term(q["query"]) for q in queries})!=len(queries)
            or len({q["checkpoint"] for q in queries})!=1
            or not any(e["type"]=="explores" and all(e[k]==study["target"][k] for k in ("id","revision")) for e in result["relations"])):
        raise ValueError("Search pack, attribution or scientific subject differs")
    results={}
    for q in queries:
        cp=db.execute("SELECT seq FROM publications WHERE id=?",(q["checkpoint"],)).fetchone()
        if not cp or q["sequence"]!=cp[0] or q["schema"]!="atlas.prior-work-query/1" or q["corpus"]!="atlas_publications":
            raise ValueError("Unknown search checkpoint or corpus")
        args=[cp[0],q["query"],q["query"]]
        kind=" AND r.kind=?" if q["kind"] else ""
        if q["kind"]:args.append(q["kind"])
        rows=db.execute("""WITH h AS (SELECT id,max(seq) AS seq FROM revisions WHERE seq<=? GROUP BY id)
           SELECT r.id,r.revision,r.title FROM revisions r JOIN h USING(id,seq)
           WHERE (instr(lower(r.title),lower(?))>0 OR instr(lower(json_extract(r.body,'$.content.body')),lower(?))>0)"""
           +kind+" ORDER BY r.id LIMIT 21",args).fetchall()
        matches=[dict(zip(["id","revision","title"],row)) for row in rows[:20]]
        if (q["results"]!=matches or q["truncated"]!=(len(rows)>20)
                or q["sha256"]!=digest(canonical({k:v for k,v in q.items() if k!="sha256"}))):
            raise ValueError("Archived query did not reproduce the recorded search results")
        results.update({r["revision"]:r["id"] for r in matches})
    selected=study["considered"]
    if (len({r["revision"] for r in selected})!=len(selected) or any(results.get(r["revision"])!=r["id"] for r in selected)):
        raise ValueError("Considered revision is absent from this search")
    subjects=[[term(q["query"]),[r["revision"] for r in q["results"]],q["truncated"]] for q in queries]
    subjects.sort(key=lambda row: row[0] if modern_order else row[0].encode("utf-16-be"))
    if study["identity"]!=digest(canonical([study["target"],subjects])):
        raise ValueError("Search identity differs")
    reviews=round_.get("prior_work_reviews",[])
    seals=round_["commitments"]+([round_["senior_commitment"]] if round_.get("senior_commitment") else [])
    if ([r["commitment"] for r in reviews]!=seals or any(r["sha256"]!=study["sha256"] or not r["assessment"].strip()
            or (study.get("review_method") and not r.get("opened_at"))
            or not any(q["sha256"]==r["receipt"] and q["query"]==r["query"] for q in queries) for r in reviews)):
        raise ValueError("Missing independent sampled search replay")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_prior_work(identity TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM verified_prior_work WHERE identity=?",(study["identity"],)).fetchone():
        raise ValueError("Duplicate prior-work search")
    db.execute("INSERT INTO verified_prior_work VALUES(?)",(study["identity"],))


def verify_omission(db, source, omission):
    study=source.get("prior_work")
    row=db.execute("SELECT seq FROM revisions WHERE id=? AND revision=?",(omission["prior"]["id"],omission["prior"]["revision"])).fetchone()
    if (not study or omission["search"]!=study["identity"] or not row or row[0]>study["queries"][0]["sequence"]
            or any(p["id"]==omission["prior"]["id"] for p in study["considered"])):
        raise ValueError("Omission differs from original search scope or date")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_prior_misses(search TEXT, prior TEXT, PRIMARY KEY(search,prior))")
    key=(study["identity"],omission["prior"]["id"])
    if db.execute("SELECT 1 FROM verified_prior_misses WHERE search=? AND prior=?",key).fetchone():
        raise ValueError("Repeated correction for the same prior work")
    db.execute("INSERT INTO verified_prior_misses VALUES(?,?)",key)
