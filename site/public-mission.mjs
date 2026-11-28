import { external, insist, now } from "./record.mjs";

function missionURL(input) {
  const u = new URL(external(input));
  insist(
    u.origin === "https://prove2.me" &&
      !u.search &&
      !u.hash &&
      /^\/missions\/[^/]{1,1000}$/.test(u.pathname),
    "Supply a public Prove2Me mission permalink",
  );
  let slug;
  try {
    slug = decodeURIComponent(u.pathname.slice("/missions/".length));
  } catch {
    slug = "";
  }
  insist(
    slug && !/[\x00-\x1f\x7f/\\?#]/.test(slug) && ![".", ".."].includes(slug),
    "Invalid mission permalink",
  );
  return (
    u.origin +
    "/missions/" +
    encodeURIComponent(slug).replace(
      /[!'()*]/g,
      (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
    )
  );
}

export async function publicMission(input) {
  const url = missionURL(input);
  const res = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  insist(
    res.status === 200 &&
      res.headers.get("content-type")?.includes("text/html"),
    "Mission is unavailable at that public permalink",
  );
  const tags = {};
  const parsed = new HTMLRewriter()
    .on("meta[property]", {
      element(node) {
        const prop = node.getAttribute("property");
        if (prop === "og:url" || prop === "og:title")
          tags[prop] = node.getAttribute("content");
      },
    })
    .transform(res);
  const reader = parsed.body.getReader();
  let n = 0;
  try {
    while (!(tags["og:url"] && tags["og:title"])) {
      const part = await reader.read();
      if (part.done) break;
      n += part.value.byteLength;
      insist(n <= 512 * 1024, "Mission metadata exceeds the public read limit");
    }
  } finally {
    await reader.cancel();
  }
  const title = tags["og:title"]?.match(/^(.{1,500}) · Prove2Me$/u)?.[1];
  insist(
    title && tags["og:url"] && missionURL(tags["og:url"]) === url,
    "The public page did not identify that mission",
  );
  return { url: tags["og:url"], title, observed_at: now() };
}
