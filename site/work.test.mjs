import { test } from "node:test";
import assert from "node:assert/strict";
import { workRoute } from "./work.mjs";
const get = (path) => workRoute({}, new URL(path, "https://atlas.xeroth.ai"));
test("all migrated briefs, original search contract and contribution targets", async () => {
  const data = await (await get("/api/work")).json();
  assert.equal(data.total, 9);
  for (const t of data.items) {
    const detail = await (await get("/api/work/" + t.id)).json();
    assert.equal(detail.question, t.question);
    assert.match(
      await (await get("/work/" + t.id + "/brief.md")).text(),
      new RegExp(t.id),
    );
    assert.ok(
      (await (await get("/work/" + t.id + "/return")).text()).includes(
        t.atlas_id,
      ),
    );
  }
  const first = await (await get("/api/work?kind=reading&page_size=1")).json();
  const next = await (await get(first.next)).json();
  assert.equal(next.page, 2);
  assert.notEqual(next.items[0].id, first.items[0].id);
  assert.equal(
    (await (await get("/api/return-schema.json")).json()).properties.task_id
      .enum.length,
    9,
  );
});
