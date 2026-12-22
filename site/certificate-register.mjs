import {proofOnHoldSQL} from "./contribution-certificates.mjs";
import { all, insist } from "./record.mjs";
import { esc, heading, link, page, url } from "./views.mjs";

export async function certificateRegister(req, env) {
  insist(["GET", "HEAD"].includes(req.method), "Use GET", 405);
  const path = new URL(req.url);
  const raw = path.searchParams.get("before");
  insist(
    raw === null || /^[1-9][0-9]{0,12}$/.test(raw),
    "Invalid publication cursor",
  );
  const tables = await all(
    env,
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('certificate_chain_jobs','contribution_certificates')",
  );
  const has = (name) => tables.some((t) => t.name === name);
  const job = (role) =>
    has("certificate_chain_jobs")
      ? `(SELECT j.tx_hash FROM certificate_chain_jobs j WHERE j.contribution=c.contribution AND j.role='${role}' AND j.status='confirmed'
        AND j.chain=CASE c.mode WHEN 'test' THEN 84532 ELSE 8453 END LIMIT 1)`
      : "NULL";
  const rows = has("contribution_certificates")
    ? await all(
        env,
        `
    SELECT p.seq,c.contribution,c.record,c.revision,c.publication,c.field,c.mode,
      json_extract(r.body,'$.content.title') AS title, json_extract(r.body,'$.content.authors') AS authors,
      ${proofOnHoldSQL} AS proof_on_hold,
      ${job("recorder")} AS recorded_transaction,${job("relayer")} AS mint_transaction
    FROM contribution_certificates c JOIN publications p ON p.id=c.publication AND p.archived=1
    JOIN revisions r ON r.id=c.record AND r.revision=c.revision
    WHERE p.seq<? AND c.mode=? AND EXISTS(SELECT 1 FROM json_each(p.payload,'$.certificate_contributions') WHERE value=c.contribution)
    ORDER BY p.seq DESC LIMIT 51`,
        raw ? Number(raw) : Number.MAX_SAFE_INTEGER,
        env.PREVIEW_KEY ? "test" : "live",
      )
    : [];
  const results = rows.slice(0, 50).map((r) => ({
    publication: r.publication,
    sequence: r.seq,
    contribution: r.contribution,
    result: { id: r.record, revision: r.revision, title: r.title },
    field: r.field,
    research_credit: JSON.parse(r.authors).map((a) => a.name),
    network: r.mode === "test" ? "Base Sepolia" : "Base",
    ...(r.proof_on_hold && !r.mint_transaction ? {claim_status:"awaiting_statement_qualification"} : {}),
    manifest: "/api/v1/certificates/" + r.contribution + "/manifest.json",
    recorded_transaction: r.recorded_transaction,
    mint_transaction: r.mint_transaction,
  }));
  const next = rows.length > 50 ? results.at(-1).sequence : null;
  if (path.pathname.startsWith("/api/"))
    return Response.json({ results, next_before: next });
  return page(
    "Research certificates",
    heading("Research certificates") +
    "<p>Research credit is recorded with published work. An entitlement, when enabled, is a separate record. Minting is optional and requires a separate claim. Base Sepolia is a test network. Live issuance is off. You never need a wallet to contribute or referee.</p>" +
      (results.length
        ? results
            .map((r) => {
              const explorer =
                r.network === "Base Sepolia"
                  ? "https://base-sepolia.blockscout.com/tx/"
                  : "https://basescan.org/tx/";
              return (
                "<section><h2>" +
                link(
                  "/records/" +
                    url(r.result.id) +
                    "/revisions/" +
                    r.result.revision,
                  r.result.title,
                ) +
                "</h2><p>" +
                esc(r.research_credit.join(", ")) +
                " · " +
                esc(r.field) +
                " · " +
                r.network +
                "</p><p>" +
                link(r.manifest, "Acceptance evidence") +
                (r.claim_status ? " · Proving certificate on hold pending prior target qualification" : "") +
                (r.recorded_transaction
                  ? " · " +
                    link(
                      explorer + r.recorded_transaction,
                      "Finalised acceptance record",
                    )
                  : "") +
                (r.mint_transaction
                  ? " · " +
                    link(
                      explorer + r.mint_transaction,
                      "Finalised certificate issue",
                    )
                  : "") +
                "</p></section>"
              );
            })
            .join("")
        : "<p>There are no published certificates in this register yet.</p>") +
      (next
        ? "<p>" +
          link("/certificates?before=" + next, "Earlier certificates") +
          "</p>"
        : "") +
      "<p>" +
      link("/account/certificates", "Your certificate claims") +
      "</p>",
  );
}
