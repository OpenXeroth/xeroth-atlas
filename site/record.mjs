export class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function insist(ok, message, status = 422) {
  if (!ok) throw new Failure(status, message);
}
export const enc = new TextEncoder();
export const bytes = (v) => (typeof v === "string" ? enc.encode(v) : v);
export async function sha(data) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes(data)))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
function keyOrder(a, b) {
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
export function words(value, label, max = 8000) {
  insist(
    typeof value === "string" && value.trim() && value.length <= max,
    "Invalid " + label,
  );
  const text = value.trim();
  insist(
    !/^\s*[[{]/.test(text) &&
      !/(?:^|\n)\s*[-+\d.]+\s*(?:[,\t]\s*[-+\d.]+){2,}/.test(text) &&
      !text.includes("\0"),
    "Put numerical collections and datasets in an external archive",
  );
  return text;
}
export function external(value) {
  const url = new URL(value);
  insist(
    url.protocol === "https:" && !url.username && !url.password,
    "Supply a public HTTPS source",
  );
  return url.href;
}
export async function fields(req) {
  const max = 262144;
  insist(
    Number(req.headers.get("content-length") || 0) <= max,
    "Submission too large",
    413,
  );
  const reader = req.body?.getReader();
  let size = 0,
    decoder = new TextDecoder("utf-8", { fatal: true }),
    text = "";
  if (reader)
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        throw new Failure(413, "Submission too large");
      }
      text += decoder.decode(value, { stream: true });
    }
  text += decoder.decode();
  const params = new URLSearchParams(text),
    out = {};
  insist(
    (req.headers.get("content-type") || "").startsWith(
      "application/x-www-form-urlencoded",
    ),
    "Use form-encoded fields",
    400,
  );
  for (const [k, v] of params) {
    insist(
      !Object.hasOwn(out, k) &&
        !["__proto__", "constructor", "prototype"].includes(k),
      "Duplicate or invalid field",
      400,
    );
    out[k] = v;
  }
  return out;
}
export function markdown(r) {
  const c = r.content;
  return [
    "# " + c.title,
    "Revision " + r.revision,
    c.body,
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
    "Include your conclusion, assumptions, evidence and locators, limitations, intended credit, assistance and next step. Refer to external data by URL. Preview at /contribute.",
  ].join("\n\n");
}
