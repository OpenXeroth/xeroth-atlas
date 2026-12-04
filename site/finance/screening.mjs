// Name screening against the UK Sanctions List, refreshed by the Worker's scheduled run.
import { sha } from "../record.mjs";

export const SANCTIONS_SOURCE =
  "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml";
const KEY = "screening/uk-sanctions.json";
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

export function parseSanctions(xml) {
  requireValue(
    xml.includes("<Designations") && xml.includes("<DateGenerated>"),
    "Unexpected sanctions list format",
  );
  const names = new Set();
  for (const m of xml.matchAll(/<Name>([\s\S]*?)<\/Name>/g)) {
    const parts = [];
    for (const p of m[1].matchAll(/<Name([1-6])>([^<]*)<\/Name\1>/g))
      parts[Number(p[1]) - 1] = decode(p[2]).trim();
    const full = normal(parts.filter(Boolean).join(" "));
    if (full) names.add(full);
  }
  for (const m of xml.matchAll(
    /<NameNonLatinScript>([^<]*)<\/NameNonLatinScript>/g,
  )) {
    const n = normal(decode(m[1]));
    if (n) names.add(n);
  }
  requireValue(names.size > 1000, "Sanctions list has too few names");
  return {
    generated: xml.match(/<DateGenerated>([^<]*)</)[1],
    names: [...names].sort(),
  };
}

export async function refreshSanctionsIfDue(env) {
  const object=await env.STAGING.head(KEY);
  if (object && Date.now()-new Date(object.uploaded).getTime()<86400000) return;
  return refreshSanctions(env);
}

export async function refreshSanctions(env) {
  const r = await fetch(SANCTIONS_SOURCE, {
    signal: AbortSignal.timeout(60000),
  });
  requireValue(r.ok, "Sanctions list download failed");
  const xml = await r.text();
  const list = parseSanctions(xml);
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
  return { digest: record.digest, generated: record.generated, names: record.names.length };
}

let cache = null;
async function loaded(env) {
  if (cache && Date.now() - cache.loaded < 600000) return cache;
  const object = await env.STAGING.get(KEY);
  requireValue(object, "Sanctions screening list unavailable");
  const list = await object.json();
  requireValue(
    Date.now() - list.checked < MAX_AGE,
    "Sanctions screening list is out of date",
  );
  const pairs = new Set();
  for (const n of list.names) {
    const t = n.split(" ");
    if (t.length >= 2) pairs.add(t[0] + "|" + t[t.length - 1]);
  }
  cache = {
    loaded: Date.now(),
    digest: list.digest,
    generated: list.generated,
    exact: new Set(list.names),
    pairs,
  };
  return cache;
}

/// A possible match on the full name, or on the first and last names together, is held for review.
export async function screenName(env, legalName) {
  const list = await loaded(env);
  const n = normal(legalName);
  const t = n.split(" ");
  const possible =
    list.exact.has(n) ||
    (t.length >= 2 && list.pairs.has(t[0] + "|" + t[t.length - 1]));
  return {
    result: possible ? "possible-match" : "clear",
    list: list.digest,
    listGenerated: list.generated,
    checked: Date.now(),
  };
}
