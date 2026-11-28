import test from "node:test";
import assert from "node:assert/strict";
import { canonical, fields } from "./record.mjs";
import { mathText, page } from "./views.mjs";

test("canonical bytes preserve Python Unicode key order", () => {
  assert.equal(canonical({ "😀": 0, "\ue123": 1 }), '{"\ue123":1,"😀":0}');
  assert.throws(() => canonical(0.5));
});
test("same-origin browser forms can submit and outside form actions remain blocked", () => {
  const h = page("Question", "<p>Math</p>").headers;
  assert.equal(h.get("referrer-policy"), "same-origin");
  assert.match(h.get("content-security-policy"), /form-action 'self'/);
});
test("a displayed equation has an accessible MathML representation and text is escaped", () => {
  const result = mathText("For $x^2$ compare <script>.");
  assert.match(result, /<math/);
  assert.match(result, /&lt;script&gt;/);
});
test("intake rejects duplicate fields before preview", async () => {
  const req = new Request("https://example.invalid", {
    method: "POST",
    body: new URLSearchParams([
      ["finding", "first"],
      ["finding", "second"],
    ]),
  });
  await assert.rejects(fields(req), /Invalid field/);
});
