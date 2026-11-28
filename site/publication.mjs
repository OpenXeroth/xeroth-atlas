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
async function immutable(bucket, path, data) {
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
export async function publish(
  env,
  changes,
  observations,
  request,
  extra = () => [],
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
    await immutable(
      env.ARCHIVE,
      "records/" + encodeURIComponent(r.id) + "/" + r.revision + ".json",
      content,
    );
    rows.push({
      id: r.id,
      record: r.revision,
      base,
      status,
      envelope_sha256: await sha(content),
    });
  }
  const event = {
    schema_version: "1.0",
    parent: head?.id ?? null,
    software_commit: env.SOFTWARE_COMMIT,
    request,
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
    const manifest = canonical({
      release_id: p.id,
      through_publication: p.seq,
      event,
      chunks: [{ path, bytes: data.byteLength, sha256: await sha(data) }],
      datasets_included: false,
      licences,
    });
    await immutable(env.ARCHIVE, key(p.id), manifest);
    const last = await env.ARCHIVE.get("channels/stable.json"),
      pointer = last ? await last.json() : null;
    if (pointer?.release !== p.id) {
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
      insist(ok, "Archive checkpoint changed", 409);
    }
    await sql(env, "UPDATE publications SET archived=1 WHERE id=?", p.id).run();
  }
}
