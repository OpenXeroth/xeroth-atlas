import { decisionLabel, dispositionText, recordCopy } from "./atlas-copy.mjs";
export class Failure extends Error {
  constructor(status, message, refusal) {
    super(message);
    this.status = status;
    if (refusal) Object.assign(this, refusal);
  }
}
// A refusal may also carry its fixed code and field, which assistants read instead of the status.
export function insist(ok, message, status = 422, refusal) {
  if (!ok) throw new Failure(status, message, refusal);
}
// A refusal is a fixed code, the field it concerns and the limit it broke (null when there is none).
export function refuse(code, field = null, limit = null, status = 422) {
  throw new Failure(status, code, { code, field, limit });
}
export function demand(ok, code, field, limit, status) {
  if (!ok) refuse(code, field, limit, status);
}
export const enc = new TextEncoder();
export const bytes = (v) => (typeof v === "string" ? enc.encode(v) : v);
export async function sha(data) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes(data)))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
export function keyOrder(a, b) {
  const x = Array.from(a, (c) => c.codePointAt(0)),
    y = Array.from(b, (c) => c.codePointAt(0));
  for (let i = 0; i < Math.min(x.length, y.length); i++)
    if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}
export function canonical(v) {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v !== null && typeof v === "object")
    return (
      "{" +
      Object.keys(v)
        .sort(keyOrder)
        .map((k) => JSON.stringify(k) + ":" + canonical(v[k]))
        .join(",") +
      "}"
    );
  if (typeof v === "number")
    insist(Number.isSafeInteger(v), "Use exact mathematical expressions");
  if (typeof v === "string") insist(v.isWellFormed(), "Invalid Unicode");
  return JSON.stringify(v);
}
export async function make(kind, id, content) {
  const payload = { schema_version: "1.0", id, kind, content };
  return { ...payload, revision: await sha(canonical(payload)) };
}
export const pin = (r) => ({ id: r.id, revision: r.revision });
export const edge = (r, type, role) => ({ ...pin(r), type, role });
export const hex = (s) => /^[0-9a-f]{64}$/.test(s);
export const sql = (env, query, ...args) => env.DB.prepare(query).bind(...args);
export const all = async (env, q, ...a) =>
  (await sql(env, q, ...a).all()).results;
export const first = (env, q, ...a) => sql(env, q, ...a).first();
export const now = () => new Date().toISOString();
export function words(value, label, max = 8000, field = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")) {
  demand(typeof value === "string" && value.trim(), field + "_required", field, max);
  demand(value.length <= max, field + "_too_long", field, max);
  const text = value.trim();
  demand(
    !/^\s*[[{]/.test(text) &&
      !/(?:^|\n)\s*[-+\d.]+\s*(?:[,\t]\s*[-+\d.]+){2,}/.test(text) &&
      !text.includes("\0"),
    field + "_holds_dataset", field, null,
  );
  return text;
}
export function external(value, field = "source") {
  let url;
  try {
    url = new URL(value);
  } catch {
    refuse(field + "_not_public_https", field);
  }
  demand(url.protocol === "https:" && !url.username && !url.password, field + "_not_public_https", field);
  return url.href;
}
export async function fields(req, withFiles = false) {
  const type = req.headers.get("content-type") || "";
  const multipart = type.startsWith("multipart/form-data");
  insist(
    type.startsWith("application/x-www-form-urlencoded") || multipart,
    "Use form fields",
    400,
  );
  const max = withFiles ? (multipart ? 13 : 38) * 1024 ** 2 : 262144;
  insist(
    Number(req.headers.get("content-length") || 0) <= max,
    "Submission too large",
    413,
  );
  const chunks = [];
  let length = 0;
  const reader = req.body?.getReader();
  if (reader)
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > max) {
        await reader.cancel();
        throw new Failure(413, "Submission too large");
      }
      chunks.push(value);
    }
  const data = new Blob(chunks, { type });
  const params = multipart
    ? await new Response(data, { headers: { "content-type": type } }).formData()
    : new URLSearchParams(await data.text());
  const out = Object.create(null);
  for (const [k, value] of params) {
    insist(
      !Object.hasOwn(out, k) &&
        !["constructor", "prototype", "__proto__"].includes(k),
      "Invalid field",
      400,
    );
    if (typeof value === "string") out[k] = value;
    else {
      if (!value.size && !value.name) continue;
      insist(
        withFiles && /^attachment[1-6]_text$/.test(k),
        "Unknown upload field",
      );
      insist(value.size <= 2 * 1024 ** 2, "Attachment too large", 413);
      try {
        out[k.replace("_text","_name")] = value.name.slice(0,255);
        out[k] = new TextDecoder("utf-8", { fatal: true, ignoreBOM:true }).decode(
          await value.arrayBuffer(),
        );
      } catch {
        throw new Failure(422, "Only UTF-8 mathematical text is eligible");
      }
    }
  }
  return out;
}
export function markdown(r, view = {}) {
  const c = recordCopy(r.content);
  return [
    "# " + c.title,
    "Revision " + r.revision,
    ...(view.review_attribution?.status==="no_referee_acceptance" ? ["No referee acceptance recorded for this revision."] : []),
    c.body,
    ...(view.status?.question_disposition
      ? [
          "Question disposition: " +
            dispositionText(view.status.question_disposition),
        ]
      : []),
    ...(view.question_review
      ? [
          decisionLabel(view.status?.question_disposition, view.question_review),
          view.question_review.reason,
          "Editorial decision: https://atlas.xeroth.ai/records/" +
            encodeURIComponent(view.question_review.id) +
            "/revisions/" +
            view.question_review.revision,
        ]
      : []),
    ...Object.entries(c)
      .filter(([k]) => !["title", "body"].includes(k))
      .map(
        ([k, v]) =>
          "## " +
          k.replaceAll("_", " ") +
          "\n\n" +
          (typeof v === "string" ? v : JSON.stringify(v, null, 2)),
      ),
    "## Return your contribution",
    "Include your conclusion, assumptions, evidence and locators, limitations, intended credit, assistance and next step. Refer to external data by URL.",
    "Preview at https://atlas.xeroth.ai/contribute?record=" +
      encodeURIComponent(r.id) +
      " (check revision " +
      r.revision +
      ").",
    "Return schema: https://atlas.xeroth.ai/api/v1/return-schema.json",
  ].join("\n\n");
}

export const catalogueControl = (env) =>
  env.CATALOGUE_CONTROL ? { ...env, DB: env.CATALOGUE_CONTROL } : env;

export function fromResearchRegister(provenance) {
  return (
    provenance.origin === "migrated_aether" ||
    provenance.tool_version === "atlas-research/1"
  );
}
// The claim of a paper, or the error reported in one, that a record of Atlas's paper register holds.
export function inPaper(content) {
  const [,paper,key]=content.provenance && fromResearchRegister(content.provenance) && /^(?:aether2\/records\/)?([^/]+)\/(claims\/c\d+|errors\/[MJ]-[0-9a-f]{10})(?:\.txt)?$/.exec(content.provenance.locator) || [];
  return paper ? {paper,key} : null;
}
// Owns the copies of real work into which a program has put a known fault.
export const plantAccount = "atlas-planted";
