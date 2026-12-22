import test from "node:test";
import assert from "node:assert/strict";
import { canonical, fields } from "./record.mjs";
import { attachments } from "./attachments.mjs";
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

test("calculation intake accepts Python and its text output with their original hashes", async () => {
  for (const source of ["from fractions import Fraction\nprint(Fraction(1, 3))\n", "1/3 2/3\n"]) {
    const purpose=source.startsWith("from ")?"calculation":"output";
    const [{ meta, data }] = await attachments({attachment1_text:source, attachment1_purpose:purpose});
    assert.equal(meta.purpose,purpose);
    assert.equal(new TextDecoder().decode(data), source);
    assert.equal(meta.sha256, Buffer.from(await crypto.subtle.digest("SHA-256", data)).toString("hex"));
    await assert.rejects(attachments({attachment1_text:source, attachment1_purpose:"proof"}), {code:"attachment_not_lean_source",field:"attachment"});
  }
  for (const data of ["1,2,3\n4,5,6", "[[1,2,3]]", "PK\0", '{"observations":[1,2,3]}']) {
    await assert.rejects(attachments({attachment1_text:data, attachment1_purpose:"calculation"}));
  }
});
