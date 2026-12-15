// Screening against the UK Sanctions List (names and dates of birth) and the sanctioned digital
// currency addresses on the US OFAC list, both refreshed by the Worker's scheduled run.
import { sha, insist } from "../record.mjs";
import { requireGoogleJob } from "../google-job.mjs";

export const SANCTIONS_SOURCE =
  "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml";
// OFAC's servers refuse requests from Cloudflare (HTTP 525 on every route), so a Google Cloud job
// downloads this list and sends it to /internal/screening/ofac; see receiveOfac.
export const OFAC_SOURCE =
  "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV";
const KEY = "screening/uk-sanctions.json";
const OFAC_KEY = "screening/ofac-digital-currency.json";
const MAX_AGE = 8 * 86400000;

function requireValue(test, message) {
  if (!test) throw Error(message);
}

const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) =>
  s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e) =>
    e[0] === "#"
      ? String.fromCodePoint(
          e[1] === "x" || e[1] === "X"
            ? parseInt(e.slice(2), 16)
            : Number(e.slice(1)),
        )
      : entities[e.toLowerCase()],
  );
export const normal = (s) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();


// A listed date of birth as "yyyy-mm-dd", with "00" for a part the list leaves out, or "?" when unreadable.
function listedBirth(raw) {
  const parts = decode(raw).trim().split("/").map((p) => p.trim());
  const year = parts[parts.length - 1];
  if (!/^\d{4}$/.test(year) || year === "0000") return "?";
  const part = (p) => (/^\d{1,2}$/.test(p ?? "") ? p.padStart(2, "0") : "00");
  return parts.length === 3
    ? year + "-" + part(parts[1]) + "-" + part(parts[0])
    : parts.length === 2
      ? year + "-" + part(parts[0]) + "-00"
      : year + "-00-00";
}

/// True when a listed date of birth can be the claimant's (yyyy-mm-dd).
function sameBirth(listed, claimed) {
  if (listed === "?") return true;
  const [l, c] = [listed.split("-"), claimed.split("-")];
  return l.every((part, i) => part === "00" || part === c[i]);
}

function designationNames(text) {
  const names = [];
  for (const m of text.matchAll(/<Name>([\s\S]*?)<\/Name>/g)) {
    const parts = [];
    for (const p of m[1].matchAll(/<Name([1-6])>([^<]*)<\/Name\1>/g))
      parts[Number(p[1]) - 1] = decode(p[2]).trim();
    const full = normal(parts.filter(Boolean).join(" "));
    if (full) names.push(full);
  }
  for (const m of text.matchAll(
    /<NameNonLatinScript>([^<]*)<\/NameNonLatinScript>/g,
  )) {
    const n = normal(decode(m[1]));
    if (n) names.push(n);
  }
  return names;
}

/// Each designation keeps its names, its list reference and, for an individual, every listed date of birth.
export function parseSanctions(xml) {
  requireValue(
    xml.includes("<Designations") && xml.includes("<DateGenerated>"),
    "Unexpected sanctions list format",
  );
  const designations = [];
  const blocks = /<Designation>[\s\S]*?<\/Designation>/g;
  for (const block of xml.matchAll(blocks)) {
    const names = [...new Set(designationNames(block[0]))];
    if (!names.length) continue;
    designations.push({
      id: block[0].match(/<UniqueID>([^<]*)</)?.[1] ?? "",
      names,
      dobs: [...new Set([...block[0].matchAll(/<DOB>([^<]*)<\/DOB>/g)].map((m) => listedBirth(m[1])))],
    });
  }
  const other = designationNames(xml.replace(blocks, ""));
  if (other.length) designations.push({ id: "", names: [...new Set(other)], dobs: [] });
  const names = new Set(designations.flatMap((d) => d.names));
  requireValue(names.size > 1000, "Sanctions list has too few names");
  return {
    generated: xml.match(/<DateGenerated>([^<]*)</)[1],
    names: [...names].sort(),
    designations,
  };
}

function csvRows(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field.trim()); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (field || row.length) { row.push(field.trim()); rows.push(row); }
      row = []; field = "";
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field.trim()]);
  return rows;
}

/// The sanctioned digital currency addresses in OFAC's SDN list, keyed by lower-case address.
export function parseOfacAddresses(csv) {
  const addresses = {};
  let rows = 0;
  for (const row of csvRows(csv)) {
    if (!/^\d+$/.test(row[0] ?? "")) continue;
    rows++;
    for (const m of (row[row.length - 1] ?? "").matchAll(
      /Digital Currency Address - ([A-Z0-9]+) ([^\s;]+)/g,
    ))
      addresses[m[2].toLowerCase()] = { id: row[0], name: row[1], asset: m[1] };
  }
  requireValue(rows > 1000, "OFAC list has too few entries");
  requireValue(Object.keys(addresses).length > 50, "OFAC list has too few digital currency addresses");
  return { addresses };
}

async function stale(env, key) {
  const object = await env.STAGING.head(key);
  return !object || Date.now() - new Date(object.uploaded).getTime() >= 86400000;
}

export async function refreshSanctionsIfDue(env, request = fetch) {
  const outcomes = await Promise.allSettled([
    stale(env, KEY).then((due) => due && refreshSanctions(env, request)),
  ]);
  const failed = outcomes.find((o) => o.status === "rejected");
  if (failed) throw failed.reason;
}

async function download(source, request) {
  // Some list servers refuse a request that names no client, and a Worker sends none unless asked.
  const r = await request(source, {
    headers: { "user-agent": "Xeroth-Atlas-sanctions-screening/0.1 (https://atlas.xeroth.ai)" },
    signal: AbortSignal.timeout(60000),
  });
  requireValue(r.ok, "Sanctions list download failed: HTTP " + r.status + " from " + new URL(source).host);
  return r.text();
}

export async function refreshSanctions(env, request = fetch) {
  const xml = await download(SANCTIONS_SOURCE, request);
  const { names, ...list } = parseSanctions(xml);
  const record = {
    source: SANCTIONS_SOURCE,
    checked: Date.now(),
    digest: await sha(xml),
    ...list,
  };
  await env.STAGING.put(KEY, JSON.stringify(record), {
    httpMetadata: { contentType: "application/json" },
  });
  cache = null;
  return { digest: record.digest, generated: record.generated, names: names.length };
}

/// The list as the Google Cloud copy job sends it; the job's Google identity is checked first.
export async function receiveOfac(req, env, authorize = requireGoogleJob) {
  insist(req.method === "POST", "Method not allowed", 405);
  await authorize(req, env.OFAC_COPY_GOOGLE_SUB, new URL("/internal/screening/ofac", env.NATIVE_ORIGIN).href);
  return Response.json(await storeOfac(env, await req.text()));
}

async function storeOfac(env, csv) {
  const list = parseOfacAddresses(csv);
  const record = {
    source: OFAC_SOURCE,
    checked: Date.now(),
    generated: new Date().toISOString().slice(0, 10),
    digest: await sha(csv),
    ...list,
  };
  await env.STAGING.put(OFAC_KEY, JSON.stringify(record), {
    httpMetadata: { contentType: "application/json" },
  });
  ofacCache = null;
  return { digest: record.digest, generated: record.generated, addresses: Object.keys(list.addresses).length };
}

async function stored(env, key, what) {
  const object = await env.STAGING.get(key);
  requireValue(object, what + " screening list unavailable");
  const list = await object.json();
  requireValue(
    Date.now() - list.checked < MAX_AGE,
    what + " screening list is out of date",
  );
  return list;
}

let cache = null;
async function loaded(env) {
  if (cache && Date.now() - cache.loaded < 600000) return cache;
  const list = await stored(env, KEY, "Sanctions");
  requireValue(Array.isArray(list.designations), "Sanctions screening list lacks dates of birth");
  const exact = new Map(), pairs = new Map();
  const add = (map, key, designation) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(designation);
  };
  for (const d of list.designations)
    for (const n of d.names) {
      add(exact, n, d);
      const t = n.split(" ");
      if (t.length >= 2) add(pairs, t[0] + "|" + t[t.length - 1], d);
    }
  cache = { loaded: Date.now(), digest: list.digest, generated: list.generated, exact, pairs };
  return cache;
}

/// Every listed person whose full name, or first and last names together, match are possible matches.
/// A match clears only when the person has listed dates of birth and each differs from the claimant's.
export async function screenName(env, legalName, birthDate) {
  const list = await loaded(env);
  const n = normal(legalName);
  const t = n.split(" ");
  const found = new Set([
    ...(list.exact.get(n) ?? []),
    ...(t.length >= 2 ? list.pairs.get(t[0] + "|" + t[t.length - 1]) ?? [] : []),
  ]);
  const held = [], cleared = [];
  for (const d of found) {
    const entry = { id: d.id, name: d.names[0], dates_of_birth: d.dobs };
    const differs = /^\d{4}-\d\d-\d\d$/.test(birthDate ?? "") && d.dobs.length > 0 &&
      d.dobs.every((dob) => !sameBirth(dob, birthDate));
    (differs ? cleared : held).push(entry);
  }
  return {
    result: held.length ? "possible-match" : "clear",
    matches: held.slice(0, 10),
    cleared_by_birth_date: cleared.slice(0, 10),
    list: list.digest,
    listGenerated: list.generated,
    checked: Date.now(),
  };
}

let ofacCache = null;
/// A wallet on OFAC's sanctioned digital currency addresses is held.
export async function screenWallet(env, wallet) {
  if (!ofacCache || Date.now() - ofacCache.loaded >= 600000) {
    const list = await stored(env, OFAC_KEY, "OFAC");
    requireValue(list.addresses && typeof list.addresses === "object", "OFAC screening list unavailable");
    ofacCache = { loaded: Date.now(), digest: list.digest, generated: list.generated, addresses: new Map(Object.entries(list.addresses)) };
  }
  const match = ofacCache.addresses.get(String(wallet).toLowerCase());
  return {
    result: match ? "possible-match" : "clear",
    match: match ?? null,
    list: ofacCache.digest,
    listGenerated: ofacCache.generated,
    checked: Date.now(),
  };
}
