import { external, first, insist, now, sha } from "./record.mjs";

const origin = "https://atlas.xeroth.ai";
const legacy = "https://prove2.me";
const missionId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const archiveHash = "c11c81044fc4b6982c6b1ba5213d4d45ae7b494c1eaea409a7e351e338dbdcbf";
const cache = new WeakMap();

async function historicalMissions(env) {
  const bucket = env.PUBLISHED_ARCHIVE || env.ARCHIVE;
  if (cache.has(bucket)) return cache.get(bucket);
  const obj = await bucket.get("imports/historical-missions/" + archiveHash + ".json");
  insist(obj, "Historical mission register unavailable", 503);
  const bytes = await obj.arrayBuffer();
  insist(await sha(bytes) === archiveHash, "Historical mission register differs", 503);
  const register = JSON.parse(new TextDecoder().decode(bytes));
  cache.set(bucket, register);
  return register;
}

export async function historicalMission(env, id) {
  const register = await historicalMissions(env);
  const entry = register.missions.find(m => m.id === id);
  insist(entry, "Unknown historical mission", 404);
  return {id, title:entry.title, original:entry.url, observed_at:register.observed_at};
}

export async function publicMission(env, input) {
  const u = new URL(external(input));
  insist(!u.hash && [origin, legacy].includes(u.origin), "Supply an Atlas mission or a retained mission permalink");
  let path;
  try { path = decodeURIComponent(u.pathname); }
  catch { insist(false, "Invalid mission permalink"); }
  const prefix = "/missions/urn:xeroth-atlas:question:";
  if (u.origin === origin && path.startsWith(prefix)) {
    const uuid = path.slice(prefix.length);
    insist(missionId.test(uuid) && !u.search, "Invalid Atlas mission");
    const id = "urn:xeroth-atlas:question:" + uuid;
    const row = await first(env, `SELECT r.title,r.revision,json_extract(r.body,'$.content.created_at') AS observed_at
      FROM revisions r JOIN heads h USING(id,revision) WHERE r.id=? AND r.kind='question'`, id);
    insist(row, "Unknown Atlas mission", 404);
    // An undated import can still be observed now. Keep the original revision intact.
    return {url:origin + "/missions/" + encodeURIComponent(id), title:row.title, observed_at:row.observed_at ?? now(), revision:row.revision};
  }
  const historic = u.origin === origin && path === "/proof-returns";
  const id = u.searchParams.get("mission");
  insist(historic ? missionId.test(id) && [...u.searchParams].length === 1 :
    u.origin === legacy && !u.search && /^\/missions\/[^/]+$/.test(path), "Invalid historical mission permalink");
  const archive = await historicalMissions(env);
  const found = archive.missions.find(m => historic ? m.id === id :
    m.url && decodeURIComponent(new URL(m.url).pathname) === path);
  insist(found, "Unknown historical mission", 404);
  return {url:origin + "/proof-returns?mission=" + found.id, title:found.title, observed_at:archive.observed_at};
}
