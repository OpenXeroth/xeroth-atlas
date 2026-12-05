import {verifiedSource} from "./source-authority.mjs";
import registry from "../schemas/source-passages.json" with { type: "json" };
import { verifyPassage } from "./assets/source-checks/passage.mjs";
import { bytes, canonical, insist, sha } from "./record.mjs";
import { esc, heading, link, page } from "./views.mjs";
export const passageSources = registry;
export async function checkSourcePassage(receipt) {
  try {
    if(receipt?.checker==="atlas.source-passage/2") {
      const {attestation,...witness}=receipt;
      const entry=await verifiedSource(attestation,witness.file_sha256);
      return await verifyPassage({[witness.file_sha256]:entry},{...witness,checker:"atlas.source-passage/1"});
    }
    return await verifyPassage(registry, receipt);
  } catch (e) {
    insist(false, e.message);
  }
}
export async function passageEvidence(text, url) {
  if (!text) return null;
  insist(
    typeof text === "string" && text.length <= 20000,
    "Passage receipt exceeds 20 KB",
  );
  let receipt;
  try {
    receipt = JSON.parse(text);
  } catch {
    insist(false, "Supply a JSON passage receipt");
  }
  const entry = await checkSourcePassage(receipt);
  insist(
    ["src", "abs", "pdf"].some(
      (kind) => url === "https://arxiv.org/" + kind + "/" + entry.paper,
    ),
    "The cited paper version differs from the verified passage",
  );
  const data = bytes(canonical(receipt)),
    h = await sha(data);
  return {
    data,
    meta: {
      purpose: "checker_receipt",
      media_type: "application/json",
      sha256: h,
      bytes: data.length,
      license:
        "Receipt metadata Apache-2.0. The excerpt retains its original source terms.",
      url:
        "https://archive.atlas.xeroth.ai/objects/sha256/" +
        h.slice(0, 2) +
        "/" +
        h,
    },
  };
}
export async function passageRoute(req) {
  const api = new URL(req.url).pathname.startsWith("/api/");
  if (req.method === "GET" || req.method === "HEAD") {
    if (api) return Response.json(registry);
    return page(
      "Verify a source passage",
      heading("Verify a source passage") +
        '<form id="publisher"><h2>Check a versioned arXiv paper</h2><label>arXiv identifier, including version<input name="paper" required placeholder="2401.01234v1" maxlength="64"></label><label>TeX member if the archive has several files<input name="file" maxlength="250"></label><label>Exact quotation, up to 160 UTF-8 bytes<textarea name="quote" required></textarea></label><label>Byte offset if the quotation repeats<input name="offset" type="number" min="0"></label><button>Check against the publisher</button></form><p id="publisher-status" role="status"></p><label>Publisher passage receipt<textarea id="publisher-receipt" readonly rows="6"></textarea></label><h2>Check a file from the registered collection</h2>'+
        "<p>Choose an original TeX file and enter the exact words. Your browser checks the file against the registered author archive and builds a short receipt. Atlas can verify the quoted bytes and their position from that receipt.</p><ul>" +
        Object.values(registry)
          .map(
            (s) =>
              "<li>" + link(s.source, s.paper) + " · " + esc(s.file) + "</li>",
          )
          .join("") +
        '</ul><form id="passage" data-checker="/api/v1/checks/source-passage"><label>Original TeX file<input type=file name=file required></label><label>Exact quotation, up to 160 UTF-8 bytes<textarea name=quote required></textarea></label><label>Byte offset, if the quote occurs more than once<input type=number min=0 name=offset></label><button>Verify passage</button></form><p id=message role=status></p><label>Receipt for the contribution desk<textarea id=receipt readonly rows=6></textarea></label>' +
        link("/contribute", "Open the contribution desk") +
        '<script type=module src="/source-checks/passage-form.mjs"></script>',
      200,
      {
        "content-security-policy":
          "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      },
    );
  }
  insist(api && req.method === "POST", "Use GET or POST", 405);
  insist(
    req.headers.get("content-type")?.split(";")[0] === "application/json",
    "Use JSON",
    415,
  );
  let size = 0;
  const parts = [];
  for await (const part of req.body || []) {
    size += part.byteLength;
    insist(size <= 20000, "Passage receipt exceeds 20 KB", 413);
    parts.push(part);
  }
  let value;
  try {
    value = JSON.parse(await new Blob(parts).text());
  } catch {
    insist(false, "Invalid passage receipt");
  }
  const source = await checkSourcePassage(value);
  return Response.json({
    paper: source.paper,
    file: source.file,
    offset: value.offset,
    quote: value.quote,
    sha256: await sha(canonical(value)),
    scope: "Exact source bytes at the stated offset",
  });
}
