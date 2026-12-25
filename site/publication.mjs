import validators from "./.generated/validators.cjs";
import { releaseAcceptances,reviewEvidence } from "./acceptance-manifest.mjs";
import {
  canonical,
  bytes,
  sha,
  insist,
  sql,
  all,
  first,
  hex,
} from "./record.mjs";
const key = (id) => "releases/" + id + "/manifest.json";
export async function immutable(bucket, path, data) {
  const created = await bucket.put(path, data, {
    onlyIf: { etagDoesNotMatch: "*" },
  });
  if (!created) {
    const prior = await bucket.get(path);
    insist(
      prior && (await sha(await prior.arrayBuffer())) === (await sha(data)),
      "Immutable object conflict",
      409,
    );
  }
}
/// Two publications can be prepared at once, for instance a referee's credit and an editor's acceptance. The archive accepts
/// only one for each parent, so the one that lost is prepared again on the new latest publication.
export async function publish(...args) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await publishOnce(...args);
    } catch (error) {
      if (attempt >= 10 || !/publication checkpoint conflict/.test(String(error?.message ?? error))) throw error;
    }
  }
}
async function publishOnce(
  env,
  changes,
  observations,
  request,
  extra = () => [],
  contribution = null,
) {
  const prior = await first(
    env,
    "SELECT id FROM publications WHERE json_extract(payload,'$.request')=?",
    request,
  );
  if (prior) return prior.id;
  const head = await first(
    env,
    "SELECT id FROM publications ORDER BY seq DESC LIMIT 1",
  );
  const rows = [];
  for (const { r, base, status } of changes) {
    for(const [name,validate,value] of [["record",validators.record,r],["status",validators.status,status]]){
      if(validate(value))continue;
      const error=validate.errors?.[0];
      const key=error?.params?.missingProperty || error?.params?.additionalProperty || "";
      insist(false,"The "+r.kind+" "+name+" fails the public archive schema at "+(error?.instancePath || "/")+
        (key ? "/"+key : "")+" ("+(error?.keyword || "validation")+")",422);
    }
    const content = canonical(r);
    insist(
      (await sha(
        canonical({
          schema_version: r.schema_version,
          kind: r.kind,
          id: r.id,
          content: r.content,
        }),
      )) === r.revision,
      "Invalid content digest",
    );
    rows.push({
      id: r.id,
      record: r.revision,
      base,
      status,
      envelope_sha256: await sha(content),
    });
  }
  insist(observations.every(obs=>validators.observation(obs)), "Invalid public observation",422);
  if (Array.isArray(contribution)) {
    insist(contribution.length>0 && contribution.every(hex) && new Set(contribution).size===contribution.length,
      "Each accepted contribution must have its own fingerprint",422);
  }
  // Keep the complete evidence in the release even when there is no entitlement.
  // The archived result and decision are both immutable members of this event.
  const decision=changes.find(({r})=>r.kind==="review_decision" && (r.content.referee_round?.assistant_pair || r.content.referee_round?.decided_by))?.r;
  let evidence;
  if(decision){
    const target=decision.content.target;
    const result=changes.find(({r})=>r.id===target.id && r.revision===target.revision)?.r;
    insist(!contribution && result,"This decision requires its exact result and no entitlement",409);
    evidence=await reviewEvidence(result,decision);
  }
  const event = {
    ...(evidence ? {uncertified_review:evidence} : {}),
    schema_version: "1.0",
    parent: head?.id ?? null,
    software_commit: env.SOFTWARE_COMMIT,
    request,
    ...(contribution ? {certificate_contributions:(Array.isArray(contribution) ? [...contribution].sort() : [contribution])} : {}),
    changes: rows,
    observations,
  };
  const pid = await sha(canonical(event));
  const batch = [
    sql(
      env,
      "INSERT INTO publications(id,payload) VALUES(?,?)",
      pid,
      canonical(event),
    ),
  ];
  for (const { r, status } of changes) {
    batch.push(
      sql(
        env,
        "INSERT INTO revisions VALUES(?,?,?,?,?,?,(SELECT seq FROM publications WHERE id=?))",
        r.id,
        r.revision,
        r.kind,
        r.content.title,
        canonical(r),
        canonical(status),
        pid,
      ),
      sql(
        env,
        "INSERT INTO heads VALUES(?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision",
        r.id,
        r.revision,
      ),
    );
    for (const alias of r.content.legacy_aliases || [])
      batch.push(
        sql(
          env,
          "INSERT INTO aliases VALUES(?,?) ON CONFLICT(path) DO UPDATE SET id=CASE WHEN aliases.id=excluded.id THEN aliases.id ELSE NULL END",
          alias,
          r.id,
        ),
      );
    for (const e of r.content.relations)
      batch.push(
        sql(
          env,
          "INSERT INTO relations VALUES(?,?,?,?,?,?)",
          r.id,
          r.revision,
          e.type,
          e.id,
          e.revision,
          e.role,
        ),
      );
  }
  for (const o of observations)
    batch.push(
      sql(
        env,
        "INSERT INTO observations VALUES((SELECT seq FROM publications WHERE id=?),?,?,?)",
        pid,
        o.target.id,
        o.target.revision,
        canonical(o),
      ),
    );
  await env.DB.batch([...batch, ...extra(pid)]);
  return pid;
}
export async function flush(env) {
  for (const p of await all(
    env,
    "SELECT * FROM publications WHERE archived=0 ORDER BY seq LIMIT 10",
  )) {
    const event = JSON.parse(p.payload);
    let lines = "",
      licences = {};
    for (const c of event.changes) {
      const r = await first(
        env,
        "SELECT body FROM revisions WHERE id=? AND revision=?",
        c.id,
        c.record,
      );
      const record = JSON.parse(r.body);
      for (const artifact of record.content.artifacts) {
        const h = artifact.sha256,
          objectKey = "objects/sha256/" + h.slice(0, 2) + "/" + h;
        if (await env.ARCHIVE.head(objectKey)) continue;
        const staged = await env.STAGING.get(objectKey);
        insist(staged, "Committed artifact missing", 503);
        const data = await staged.arrayBuffer();
        insist(
          data.byteLength === artifact.bytes && (await sha(data)) === h,
          "Committed artifact differs",
          503,
        );
        await immutable(env.ARCHIVE, objectKey, data);
      }
      await immutable(
        env.ARCHIVE,
        "records/" + encodeURIComponent(c.id) + "/" + c.record + ".json",
        r.body,
      );
      lines += r.body + "\n";
      licences[c.record] = JSON.parse(r.body).content.licensing;
    }
    const path = "releases/" + p.id + "/records-00000.jsonl.gz";
    let chunk = await env.ARCHIVE.get(path);
    if (!chunk) {
      const stream = new Blob([lines])
        .stream()
        .pipeThrough(new CompressionStream("gzip"));
      const data = await new Response(stream).arrayBuffer();
      await immutable(env.ARCHIVE, path, data);
      chunk = await env.ARCHIVE.get(path);
    }
    const data = await chunk.arrayBuffer();
    const logical = await new Response(
      new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text();
    insist(logical === lines, "Archive chunk contents differ", 503);
    const acceptances = [];
    const owed = event.certificate_contributions ? await releaseAcceptances(env,p.id) : [];
    insist(canonical(owed.map(r=>r.manifest.contribution))===canonical(event.certificate_contributions || []),
      "Certificate entries differ from the committed publication",503);
    for (const receipt of owed) {
      const path = "certificates/sha256/" + receipt.digest + ".json";
      await immutable(env.ARCHIVE,path,receipt.bytes);
      acceptances.push({contribution:receipt.manifest.contribution,sha256:receipt.digest,path});
    }
    const manifest = canonical({
      release_id: p.id,
      through_publication: p.seq,
      event,
      chunks: [{ path, bytes: data.byteLength, sha256: await sha(data) }],
      ...(acceptances.length ? {acceptances} : {}),
      datasets_included: false,
      licences,
    });
    await immutable(env.ARCHIVE, key(p.id), manifest);
    const last = await env.ARCHIVE.get("channels/stable.json"),
      pointer = last ? await last.json() : null;
    if ((pointer?.sequence ?? 0) < p.seq) {
      insist(
        (pointer?.release ?? null) === event.parent,
        "Another release owns the archive checkpoint",
        409,
      );
      const ok = await env.ARCHIVE.put(
        "channels/stable.json",
        canonical({
          release: p.id,
          sequence: p.seq,
          sha256: await sha(manifest),
        }),
        {
          onlyIf: last ? { etagMatches: last.etag } : { etagDoesNotMatch: "*" },
          httpMetadata: { cacheControl: "no-cache" },
        },
      );
      if (!ok) {
        const winner = await env.ARCHIVE.get("channels/stable.json");
        insist(
          winner && (await winner.json()).sequence >= p.seq,
          "Archive checkpoint changed",
          409,
        );
      }
    }
    await sql(env, "UPDATE publications SET archived=1 WHERE id=?", p.id).run();
  }
}
