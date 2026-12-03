import { createRemoteJWKSet, jwtVerify } from "jose";
import { sha, insist } from "./record.mjs";
import { page, heading, link, esc, url } from "./views.mjs";
const prefix = "collections/cloud/",
  head = prefix + "current.json";
const fields = (r, allowed) => Object.keys(r).every((k) => allowed.includes(k));
const allowedName = /^[A-Za-z0-9_.=-]{1,160}$/;
const hash = /^[a-f0-9]{64}$/;
const inventoryAudience = "https://atlas.xeroth.ai/internal/cloud-collections";
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
export async function storeCloud(req, env, keys = googleKeys) {
  const bearer = req.headers.get("authorization") || "";
  insist(req.method === "POST" && env.INVENTORY_GOOGLE_SUB && bearer.startsWith("Bearer "), "Inventory identity required", 403);
  try {
    await jwtVerify(bearer.slice(7), keys, {
      algorithms: ["RS256"], issuer: "https://accounts.google.com",
      audience: inventoryAudience, subject: env.INVENTORY_GOOGLE_SUB, requiredClaims: ["exp"],
    });
  } catch {
    insist(false, "Inventory identity required", 403);
  }
  const { groups } = await req.json();
  insist(
    Array.isArray(groups) && groups.length && groups.length <= 20000,
    "Invalid cloud collection list",
  );
  const identities = new Set();
  for (const g of groups) {
    insist(
      fields(g, [
        "bucket",
        "prefix",
        "objects",
        "bytes",
        "updated",
        "fingerprint",
        "references",
        "noncurrent",
        "noncurrent_bytes",
      ]) &&
        ["aether-xeroth-memory", "aether-xeroth-evidence"].includes(g.bucket) &&
        typeof g.prefix === "string" &&
        (!g.prefix || g.prefix.split("/").every((x) => allowedName.test(x))) &&
        !g.prefix.includes("..") &&
        hash.test(g.fingerprint) &&
        Number.isSafeInteger(g.bytes) &&
        g.bytes >= 0 &&
        Number.isSafeInteger(g.objects) &&
        g.objects >= 0 &&
        (g.objects || g.noncurrent) &&
        [g.noncurrent ?? 0, g.noncurrent_bytes ?? 0].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) &&
        Number.isFinite(Date.parse(g.updated)) &&
        (!g.references ||
          (Array.isArray(g.references) &&
            g.references.every(
              (r) =>
                fields(r, [
                  "name",
                  "generation",
                  "crc32c",
                  "bytes",
                  "noncurrent",
                ]) &&
                allowedName.test(r.name) &&
                /^\d+$/.test(r.generation) &&
                /^[A-Za-z0-9+/]{6}==$/.test(r.crc32c) &&
                Number.isSafeInteger(r.bytes) &&
                r.bytes >= 0,
            ))),
      "Invalid cloud source group",
    );
    const id = g.bucket + "/" + g.prefix;
    insist(!identities.has(id), "Duplicate source group");
    identities.add(id);
  }
  const data = JSON.stringify({ groups }),
    snapshot = await sha(data),
    prior = await env.ARCHIVE.get(head);
  const previous = prior ? await prior.json() : null;
  insist(req.headers.get("x-atlas-previous-check") === (previous?.checked_at || ""), "Inventory changed during collection", 409);
  if (previous?.snapshot !== snapshot) {
    await env.ARCHIVE.put(prefix + snapshot + ".json", data, {
      httpMetadata: {
        contentType: "application/json",
        cacheControl: "public,max-age=31536000,immutable",
      },
    });
  }
  const pointer = {
    snapshot,
    versions: [...new Set([snapshot, ...(previous?.versions || [])])],
    checked_at: new Date().toISOString(),
    groups: groups.length,
    noncurrent: groups.reduce((n, g) => n + (g.noncurrent || 0), 0),
    noncurrent_bytes: groups.reduce((n, g) => n + (g.noncurrent_bytes || 0), 0),
    objects: groups.reduce((n, r) => n + r.objects, 0),
    bytes: groups.reduce((n, r) => n + r.bytes, 0),
  };
  const saved = await env.ARCHIVE.put(head, JSON.stringify(pointer), {
    onlyIf: prior ? { etagMatches: prior.etag } : { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "application/json", cacheControl: "no-cache" },
  });
  insist(saved, "Inventory changed during publication", 409);
  return Response.json(pointer);
}
export async function cloud(env, sp) {
  const current = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(head);
  if (!current) return { available: false, results: [] };
  const pointer = await current.json(),
    snapshot = sp.get("snapshot") || pointer.snapshot;
  insist(hash.test(snapshot), "Invalid cloud snapshot", 400);
  const o = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(
    prefix + snapshot + ".json",
  );
  insist(o, "Unknown cloud inventory", 404);
  const { groups } = await o.json();
  const terms = (sp.get("q") || "").toLowerCase().split(/\s+/).filter(Boolean);
  const after = Number(sp.get("after") || 0);
  insist(
    Number.isSafeInteger(after) && after >= 0,
    "Invalid cloud cursor",
    400,
  );
  const found = groups.filter(
    (g) =>
      (!sp.has("group") || sp.get("group") === g.bucket + "/" + g.prefix) &&
      terms.every((t) => (g.bucket + "/" + g.prefix).toLowerCase().includes(t)),
  );
  const results = found
    .slice(after, after + 40)
    .map(({ references, ...g }) => ({
      ...g,
      id: g.bucket + "/" + g.prefix,
      url:
        "/cloud-collections?group=" +
        url(g.bucket + "/" + g.prefix) +
        "&snapshot=" +
        snapshot,
      ...(sp.has("group") ? { references: references || [] } : {}),
    }));
  return {
    available: true,
    snapshot,
    checked_at: snapshot === pointer.snapshot ? pointer.checked_at : null,
    groups: groups.length,
    noncurrent: groups.reduce((n, g) => n + (g.noncurrent || 0), 0),
    noncurrent_bytes: groups.reduce((n, g) => n + (g.noncurrent_bytes || 0), 0),
    objects: groups.reduce((n, r) => n + r.objects, 0),
    bytes: groups.reduce((n, r) => n + r.bytes, 0),
    total: found.length,
    results,
    next: after + 40 < found.length ? after + 40 : null,
    manifest: "https://archive.atlas.xeroth.ai/" + prefix + snapshot + ".json",
  };
}
export function cloudPage(d, sp) {
  insist(d.available, "The source inventory is being prepared", 503);
  const next = new URLSearchParams(sp);
  next.set("snapshot", d.snapshot);
  next.set("after", d.next);
  const one = sp.has("group");
  if (one) insist(d.results.length, "Unknown source group", 404);
  return page(
    "Cloud research inventory",
    heading(
      one
        ? d.results[0].prefix || "Unclassified source objects"
        : "Cloud research inventory",
    ) +
      "<p>" +
      d.objects.toLocaleString() +
      " objects in " +
      d.groups.toLocaleString() +
      " source groups, with " +
      d.noncurrent.toLocaleString() +
      " earlier object generations. These totals include data, working files and caches. Source access follows the Google Cloud project’s permissions.</p>" +
      (d.checked_at
        ? "<p>Inventory checked " +
          esc(new Date(d.checked_at).toUTCString()) +
          "</p>"
        : "") +
      '<form><label>Search source groups<input type=search name=q value="' +
      esc(sp.get("q") || "") +
      '"></label><button>Search</button></form>' +
      (one
        ? d.results
            .map(
              (r) =>
                "<p>" +
                esc(
                  r.objects.toLocaleString() +
                    " objects · " +
                    r.bytes.toLocaleString() +
                    " bytes · last source update " +
                    r.updated,
                ) +
                "</p>" +
                link(
                  "https://console.cloud.google.com/storage/browser/" + r.id,
                  "Open the source directory",
                ) +
                "<p>Inventory SHA-256 <code>" +
                r.fingerprint +
                "</code></p>" +
                (r.references.length
                  ? "<h2>Versioned records</h2><ul>" +
                    r.references
                      .map(
                        (a) =>
                          "<li>" +
                          link(
                            "https://storage.googleapis.com/storage/v1/b/" +
                              r.bucket +
                              "/o/" +
                              url(r.prefix + "/" + a.name) +
                              "?generation=" +
                              a.generation,
                            a.name,
                          ) +
                          " · generation " +
                          esc(a.generation) +
                          "</li>",
                      )
                      .join("") +
                    "</ul>"
                  : ""),
            )
            .join("")
        : "<ul>" +
          d.results
            .map(
              (r) =>
                "<li>" +
                link(
                  r.url,
                  (r.prefix || "Unclassified") +
                    " · " +
                    r.bucket.split("-").pop(),
                ) +
                " · " +
                r.objects.toLocaleString() +
                " objects</li>",
            )
            .join("") +
          "</ul>") +
      (d.next !== null ? link("?" + next, "More source groups") : "") +
      "<p>" +
      link(d.manifest, "Download this inventory") +
      "</p>",
  );
}
