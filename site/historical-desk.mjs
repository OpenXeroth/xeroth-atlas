import { insist } from "./record.mjs";

// Both hostnames reach the original case writer. Keep its session separate from the Atlas publication desk.
const oldOrigin = "https://aether.xeroth.ai";
const mount = "/history";
const routes =
  /^\/(?:review-desk|correspondence|receipt|contributions|contribute|evidence|assets|proofs|papers|datasets|investigations|source-checks|work|method)(?:\/|$)/;
const writable =
  /^\/(?:review-desk|correspondence|contribute|source-checks)(?:\/|$)/;
const session = "__Host-atlas_case_key";
export function deskLink(href, source) {
  const u = new URL(href, source);
  if (u.origin !== oldOrigin)
    return ["https:", "http:", "mailto:"].includes(u.protocol) ? u.href : "#";
  if (!routes.test(u.pathname)) return u.pathname === "/" ? "/" : u.href;
  return mount + u.pathname + u.search + u.hash;
}
export async function historicalDesk(req, env) {
  const u = new URL(req.url),
    path = u.pathname.slice(mount.length) || "/review-desk";
  insist(routes.test(path), "Unknown case desk resource", 404);
  insist(
    ["GET", "HEAD", "POST"].includes(req.method),
    "Method not supported",
    405,
  );
  const post = req.method === "POST";
  if (post) {
    insist(writable.test(path), "Unknown case desk action", 405);
    insist(
      req.headers.get("origin") === u.origin,
      "Cross-origin write refused",
      403,
    );
    // The restricted preview has no access to the production case writer.
    insist(!env.PREVIEW_KEY, "Case changes use the production desk", 403);
  }
  insist(env.CASE_DESK, "Case desk unavailable", 503);
  const source = new URL(oldOrigin);
  source.pathname = path;
  source.search = u.search;
  const headers = new Headers();
  for (const key of [
    "accept",
    "content-type",
    "content-length",
    "cf-connecting-ip",
  ])
    if (req.headers.has(key)) headers.set(key, req.headers.get(key));
  const token = req.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((x) => x.startsWith(session + "="))
    ?.slice(session.length + 1);
  if (!env.PREVIEW_KEY && /^[a-f0-9]{64}$/.test(token))
    headers.set("cookie", "__Host-aether_desk=" + token);
  if (post) headers.set("origin", oldOrigin);
  const original = await env.CASE_DESK.fetch(
    new Request(source, {
      method: req.method,
      headers,
      body: post ? req.body : null,
      redirect: "manual",
    }),
  );
  const result = new Response(original.body, original);
  const cookie = result.headers.get("set-cookie");
  result.headers.delete("set-cookie");
  if (cookie && !env.PREVIEW_KEY) {
    const key = /^__Host-aether_desk=([a-f0-9]{64}|);/.exec(cookie);
    if (key)
      result.headers.set(
        "set-cookie",
        session +
          "=" +
          key[1] +
          "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" +
          (key[1] ? 28800 : 0),
      );
  }
  result.headers.set("cache-control", "private,no-store");
  result.headers.set("referrer-policy", "no-referrer");
  result.headers.set("x-content-type-options", "nosniff");
  result.headers.set("x-robots-tag", "noindex");
  result.headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  if (result.headers.has("location"))
    result.headers.set(
      "location",
      deskLink(result.headers.get("location"), source),
    );
  if (
    !result.headers.get("content-type")?.includes("text/html") ||
    req.method === "HEAD"
  )
    return result;
  const rewriter = new HTMLRewriter()
    .on("script,base,footer", {
      element(el) {
        el.remove();
      },
    })
    .on("title", {
      element(el) {
        el.setInnerContent("Case review · Xeroth Atlas");
      },
    })
    .on("header", {
      element(el) {
        el.setInnerContent(
          '<a href="/">Xeroth Atlas</a><nav><a href="/history/review-desk">Case review</a><a href="/history/correspondence">Correspondence</a><a href="/review-desk">Publication review</a></nav>',
          { html: true },
        );
      },
    })
    .on('link[rel="stylesheet"]', {
      element(el) {
        el.setAttribute("href", "/site.css");
      },
    })
    .on("a[href]", {
      element(el) {
        el.setAttribute("href", deskLink(el.getAttribute("href"), source));
      },
    })
    .on("form[action]", {
      element(el) {
        el.setAttribute("action", deskLink(el.getAttribute("action"), source));
      },
    })
    .on("img[src]", {
      element(el) {
        el.setAttribute("src", deskLink(el.getAttribute("src"), source));
      },
    });
  return rewriter.transform(result);
}
