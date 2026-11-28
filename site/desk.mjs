import {
  sha,
  first,
  all,
  sql,
  words,
  external,
  insist,
  now,
  canonical,
  make,
  edge,
  pin,
  hex,
} from "./record.mjs";
import { publish, flush } from "./publication.mjs";
export async function account(req, env) {
  const auth =
    req.headers.get("authorization")?.replace(/^Bearer /, "") ||
    /\batlas_key=([a-f0-9]{64})\b/.exec(req.headers.get("cookie") || "")?.[1];
  return auth && hex(auth)
    ? first(
        env,
        "SELECT id,credit,role FROM desk_accounts WHERE key_hash=? AND disabled=0",
        await sha(auth),
      )
    : null;
}
const status = {
  origin: "native_atlas",
  publication: "published_contribution",
  atlas_proof_check: "not_requested",
  source_correspondence: "not_reviewed",
  review: "scientifically_reviewed",
  novelty: "not_assessed",
};
async function prepared(env, d, a) {
  const row = await first(
    env,
    "SELECT body FROM revisions JOIN heads USING(id,revision) WHERE id=? AND revision=?",
    d.target,
    d.revision,
  );
  insist(
    row,
    "The target changed. Read its current revision before submitting.",
    409,
  );
  const target = JSON.parse(row.body),
    evidence = external(d.evidence);
  const fields = {
    title: words(d.title, "title", 180),
    body: words(d.finding, "conclusion"),
    method: words(d.method, "method and assumptions"),
    limits: words(d.limits, "limitations"),
    next_inference: words(d.next, "next action"),
    credit: a.credit,
    source: evidence,
    locator: words(d.locator, "source locator", 500),
    assistance: words(d.assistance, "assistance", 1000),
    target: pin(target),
  };
  return { target, fields };
}
export async function action(req, env, path, d, ctx) {
  const a = await account(req, env);
  if (path === "register" || path === "login") {
    let token = d.key;
    if (path === "register") {
      const credit = words(d.credit, "public credit", 100);
      token =
        crypto.randomUUID().replaceAll("-", "") +
        crypto.randomUUID().replaceAll("-", "");
      await sql(
        env,
        "INSERT INTO desk_accounts(id,credit,role,key_hash) VALUES(?,?,'contributor',?)",
        crypto.randomUUID(),
        credit,
        await sha(token),
      ).run();
    } else
      insist(
        hex(token) &&
          (await first(
            env,
            "SELECT id FROM desk_accounts WHERE key_hash=? AND disabled=0",
            await sha(token),
          )),
        "Invalid account key",
        403,
      );
    return {
      data: {
        signed_in: true,
        ...(path === "register" ? { personal_key: token } : {}),
      },
      cookie:
        "atlas_key=" + token + "; HttpOnly; Secure; SameSite=Strict; Path=/",
    };
  }
  insist(a, "Sign in to contribute", 401);
  if (path === "preview" || path === "submit") {
    const { fields } = await prepared(env, d, a);
    const preview = await sha(canonical(fields));
    if (path === "preview") return { data: { preview, public_fields: fields } };
    insist(
      d.preview === preview && d.attest === "yes",
      "Confirm the exact preview and your right to share it",
    );
    const id = crypto.randomUUID();
    await sql(
      env,
      "INSERT INTO drafts(id,owner,contact,nonce,proposal,status) VALUES(?,?,?,?,?,'received') ON CONFLICT(owner,nonce) DO NOTHING",
      id,
      a.id,
      d.contact?.slice(0, 320) || "",
      preview,
      canonical(fields),
    ).run();
    return {
      data: await first(
        env,
        "SELECT id,status FROM drafts WHERE owner=? AND nonce=?",
        a.id,
        preview,
      ),
    };
  }
  if (path === "follow") {
    insist(
      await first(env, "SELECT id FROM heads WHERE id=?", d.record),
      "Unknown record",
      404,
    );
    await sql(
      env,
      "INSERT OR IGNORE INTO followers VALUES(?,?)",
      a.id,
      d.record,
    ).run();
    return { data: { following: d.record } };
  }
  if (path === "mission") {
    insist(
      ["contributor", "steward", "existing"].includes(d.captain),
      "Invalid captain",
    );
    insist(
      await first(
        env,
        "SELECT id FROM heads WHERE id=? AND revision=?",
        d.record,
        d.revision,
      ),
      "Stale or unknown revision",
      409,
    );
    let target = null,
      envPin = null;
    if (d.captain === "existing") {
      insist(
        /^[a-f0-9-]{36}$/.test(d.target) &&
          /^[a-f0-9]{40}$/.test(d.environment),
        "Supply theorem UUID and full environment",
      );
      const verified = await first(
        env,
        "SELECT id FROM revisions WHERE json_extract(body,'$.content.formal.theorem_id')=? AND json_extract(body,'$.content.formal.environment.mathlib')=? AND kind IN ('statement','definition')",
        d.target,
        d.environment,
      );
      const imported =
        verified ||
        (await first(
          env,
          "SELECT atlas_id FROM library_items WHERE uid=? AND environment=? AND snapshot=(SELECT snapshot FROM library_current)",
          d.target,
          d.environment,
        ));
      insist(
        imported,
        "Target and environment have not been observed together in a public export",
      );
      target = d.target;
      envPin = d.environment;
    }
    const id = await sha(
      canonical([a.id, d.record, d.revision, d.captain, target, envPin]),
    );
    const state =
      d.captain === "steward"
        ? "steward requested"
        : target
          ? "public target linked"
          : "prepared";
    await sql(
      env,
      "INSERT OR IGNORE INTO mission_requests VALUES(?,?,?,?,?,?,?,?,?,?)",
      id,
      a.id,
      d.record,
      d.revision,
      d.captain,
      state,
      envPin,
      target,
      null,
      now(),
    ).run();
    return { data: { id, state, record: d.record, revision: d.revision } };
  }
  const draft = await first(env, "SELECT * FROM drafts WHERE id=?", d.draft);
  insist(draft, "Unknown submission", 404);
  if (path === "withdraw") {
    insist(draft.owner === a.id, "Unknown submission", 404);
    const updated = await sql(
      env,
      "UPDATE drafts SET status='withdrawn' WHERE id=? AND status IN ('received','screening','review','revision requested')",
      d.draft,
    ).run();
    insist(updated.meta.changes, "This decision is already closed", 409);
    return { data: { status: "withdrawn" } };
  }
  insist(["editor", "reviewer"].includes(a.role), "Review role required", 403);
  if (path === "assess") {
    insist(
      !["accepted", "closed", "withdrawn"].includes(draft.status),
      "Already closed",
      409,
    );
    const body = canonical({
      reason: words(d.reason, "assessment"),
      inspected: words(d.inspected, "evidence inspected"),
      basis: draft.owner === a.id ? "self" : "operator",
      credit: a.credit,
    });
    const aid = crypto.randomUUID();
    await env.DB.batch([
      sql(
        env,
        "INSERT INTO assessments VALUES(?,?,?,?,?)",
        aid,
        draft.id,
        a.id,
        draft.nonce,
        body,
      ),
      sql(env, "UPDATE drafts SET status='review' WHERE id=?", draft.id),
    ]);
    return { data: { assessment: aid, status: "review" } };
  }
  insist(path === "decide" && a.role === "editor", "Editor role required", 403);
  if (draft.status === "accepted")
    return { data: { publication: draft.publication, status: "accepted" } };
  insist(
    !["closed", "withdrawn"].includes(draft.status),
    "Closed submission",
    409,
  );
  const reason = words(d.reason, "decision reason");
  if (["revision requested", "closed", "screening"].includes(d.decision)) {
    await sql(
      env,
      "UPDATE drafts SET feedback=?,status=? WHERE id=? AND status=?",
      reason,
      d.decision,
      draft.id,
      draft.status,
    ).run();
    return { data: { status: d.decision } };
  }
  insist(d.decision === "accepted", "Invalid decision");
  const assessment = await first(
    env,
    "SELECT * FROM assessments WHERE draft=? AND proposal_sha=? ORDER BY rowid DESC LIMIT 1",
    draft.id,
    draft.nonce,
  );
  insist(assessment, "A retained assessment of this preview is required");
  const f = JSON.parse(draft.proposal),
    target = await first(
      env,
      "SELECT body FROM revisions JOIN heads USING(id,revision) WHERE id=? AND revision=?",
      f.target.id,
      f.target.revision,
    );
  insist(target, "Target changed since review", 409);
  const t = JSON.parse(target.body),
    time = now(),
    id = () => crypto.randomUUID();
  const c = {
    created_at: time,
    title: f.title,
    body: f.body,
    authors: [{ name: f.credit, role: "investigation" }],
    contributors: [],
    sources: [
      {
        url: f.source,
        version: f.locator,
        locator: f.locator,
        correspondence: "as submitted",
      },
    ],
    relations: [edge(t, "explores", "revision investigated")],
    artifacts: [],
    provenance: {
      origin: "native_atlas",
      snapshot: draft.nonce,
      locator: "Reviewed browser submission",
      tool_version: "xeroth-atlas/0.1",
      assistance: f.assistance,
    },
    field: t.content.field,
    licensing: "CC-BY-4.0",
    supersedes: [],
  };
  const investigation = await make(
    "investigation",
    "urn:xeroth-atlas:investigation:" + id(),
    {
      ...c,
      method: f.method,
      outcome: f.body,
      limits: f.limits,
      next_inference: f.next_inference,
    },
  );
  const reviewed = JSON.parse(assessment.body);
  const decision = await make(
    "review_decision",
    "urn:xeroth-atlas:review_decision:" + id(),
    {
      ...c,
      title: "Review of " + f.title,
      body: reason,
      authors: [{ name: a.credit, role: "editor" }],
      contributors: [{ name: reviewed.credit, role: "assessment" }],
      relations: [edge(investigation, "interprets", "scope of acceptance")],
      target: pin(investigation),
      reviewer: { name: reviewed.credit, role: "reviewer" },
      basis: reviewed.basis,
      inspected: [reviewed.inspected],
      conclusion: reviewed.reason,
      reasons: reason,
    },
  );
  const pid = await publish(
    env,
    [investigation, decision].map((r) => ({ r, base: null, status })),
    [],
    await sha("accepted:" + draft.id + ":" + draft.nonce),
    (p) => [
      sql(
        env,
        "UPDATE drafts SET status='accepted',publication=?,feedback=? WHERE id=?",
        p,
        reason,
        draft.id,
      ),
    ],
  );
  ctx.waitUntil(flush(env));
  return {
    data: { status: "accepted", publication: pid, record: pin(investigation) },
  };
}
