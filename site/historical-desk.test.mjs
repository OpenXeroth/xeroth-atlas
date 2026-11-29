import { test } from "node:test";
import assert from "node:assert/strict";
import { deskLink, historicalDesk } from "./historical-desk.mjs";
const base = "https://atlas.xeroth.ai";
const secret = "b".repeat(64);
test("case desk passes only the case key and preserves receipt redirects on Atlas", async () => {
  let called = 0;
  const env = {
    CASE_DESK: {
      fetch: async (r) => {
        called++;
        assert.equal(r.headers.get("authorization"), null);
        assert.equal(r.headers.get("cookie"), "__Host-aether_desk=" + secret);
        assert.equal(r.headers.get("origin"), "https://aether.xeroth.ai");
        return new Response(null, {
          status: 303,
          headers: {
            location: "/receipt/example",
            "set-cookie":
              "__Host-aether_desk=" + secret + "; Path=/; Secure; HttpOnly",
          },
        });
      },
    },
  };
  const req = new Request(base + "/history/review-desk/sign-in", {
    method: "POST",
    headers: {
      origin: base,
      authorization: "Bearer unrelated",
      cookie: "atlas_key=other; __Host-atlas_case_key=" + secret,
    },
  });
  const response = await historicalDesk(req, env);
  assert.equal(called, 1);
  assert.equal(response.headers.get("location"), "/history/receipt/example");
  assert.ok(
    response.headers.get("set-cookie").startsWith("__Host-atlas_case_key="),
  );
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
});
test("case writes require the Atlas origin and an available case service", async () => {
  for (const [path, origin, env] of [
    ["review-desk/sign-in", "https://other.invalid", {}],
    ["internal/proof-return/put", base, {}],
    ["review-desk/join", base, { PREVIEW_KEY: "test" }],
  ]) {
    await assert.rejects(
      historicalDesk(
        new Request(base + "/history/" + path, {
          method: "POST",
          headers: { origin },
        }),
        env,
      ),
    );
  }
  assert.equal(
    deskLink("/review-desk/sign-in", "https://aether.xeroth.ai"),
    "/history/review-desk/sign-in",
  );
});

test("preview case writes select only the isolated case service", async () => {
  const req = () =>
    new Request(base + "/history/review-desk/sign-in", {
      method: "POST",
      headers: { origin: base },
      body: "key=test",
    });
  const env = {
    PREVIEW_KEY: "fixture",
    CASE_DESK: {
      fetch() {
        throw new Error("Production binding used");
      },
    },
  };
  await assert.rejects(historicalDesk(req(), env), /Case desk unavailable/);
  env.CASE_PREVIEW_DESK = {
    fetch() {
      return new Response(null, {
        status: 303,
        headers: { location: "/review-desk" },
      });
    },
  };
  const res = await historicalDesk(req(), env);
  assert.equal(res.headers.get("location"), "/history/review-desk");
});
