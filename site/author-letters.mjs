// What the public record says about the letters to authors: when they were written to, whether they replied, and their own
// words where they asked for them to be shown. The threads themselves stay private.
import {all, first} from "./record.mjs";

export const tableExists = async (env, name) => !!await first(env, "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", name);
const day = (at) => new Date(at).toLocaleDateString("en-GB", {day: "numeric", month: "long", year: "numeric", timeZone: "UTC"});
const PUBLISH = /^\s*publish\s*[.!]?\s*$/i;
// An author's own words, without the quoted letter, and only where they asked for them to be shown.
function shownReply(body) {
  const lines = String(body || "").split(/\r?\n/), quoted = lines.findIndex((l) => /^\s*(>|-+\s*original message|on .{5,200} wrote:\s*$|from: )/i.test(l)), own = quoted < 0 ? lines : lines.slice(0, quoted);
  if (!own.some((l) => PUBLISH.test(l))) return undefined;
  return own.filter((l) => !PUBLISH.test(l)).join("\n").replace(/[^\s()<>]+@[^\s()<>]+/g, "").trim().slice(0, 6000) || undefined;
}
// What the public record says about the letters: finding or question → {told, reply}.
export async function correspondence(env) {
  const known = new Map();
  if (!env.DB || !await tableExists(env, "author_threads")) return known;
  const messages = await all(env, "SELECT thread,direction,at,kind,body FROM author_messages WHERE kind IN ('first','reply') AND thread IS NOT NULL ORDER BY id");
  for (const t of await all(env, "SELECT ref,finding,state FROM author_threads")) {
    const own = messages.filter((m) => m.thread === t.ref), sent = own.find((m) => m.kind === "first"), replies = own.filter((m) => m.kind === "reply");
    if (!sent) continue;
    known.set(t.finding, {
      told: "Yes, on " + day(sent.at) + ". " + (replies.length ? "They replied on " + day(replies[0].at) + ({agreed: " and agree.", disputed: " and disagree."}[t.state] || ".") : "They have not replied."),
      reply: replies.map((m) => shownReply(m.body)).filter(Boolean).at(-1),
    });
  }
  return known;
}
