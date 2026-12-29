import {interfaceText} from "./calculation-replay.mjs";
import {acceptedReport} from "./error-report.mjs";
import {processing,submissionPublicity} from "./information.mjs";
import {dl, esc, form, heading, hidden, link, page, url} from "./views.mjs";
import {hex, insist} from "./record.mjs";

const lifetime = 86400;

export async function savePreview(env, owner, input, result) {
  const id = crypto.randomUUID();
  // Display only prepared contribution fields. The original input includes
  // private contact information and must stay out of the confirmation HTML.
  const f = result.public_fields;
  const summary = {
    "Public credit": f.credit,
    "Contribution type": f.mode,
    "Claim checked": f.claim_check && f.claim_check.number+". "+f.claim_check.statement,
    "Evidence assessment": f.claim_check?.outcome,
    "Sources to check": result.source_notices?.join("\n"),
    "Mission milestone": [f.milestone?.id, f.milestone?.pack?.body?.title].filter(Boolean).join(" · "),
    "Completion test": f.milestone?.pack?.body.completion_test,
    "Evidence instructions": f.milestone?.pack?.body.instructions,
    "Calculation requirements": f.milestone?.pack?.body.calculation_interface && interfaceText(f.milestone.pack.body.calculation_interface),
    "Task pack SHA-256": f.milestone?.pack?.sha256,
    "Evidence type": f.milestone?.evidence_kind?.replaceAll("_", " "),
    "Title": f.title,
    "Research field": f.error_report && f.field,
    "Passage disputed": f.error_report?.quote,
    "What is wrong": f.error_report?.statement,
    "Argument for the error": f.error_report?.argument,
    "If it is accepted": f.error_report && acceptedReport(f.error_report),
    "Finding": f.body || f.statement,
    "Method and assumptions": f.method,
    "Evidence source": f.source,
    "Version and location": f.locator,
    "Limits": f.limits,
    "Next inference": f.next_inference,
    "Assistance and prior exposure": f.assistance,
    "Reported effort": f.reported_ai?.map(x=>x.effort).join(", ") || null,
    "Models used": f.author_models?.join(", ") || (f.author_models ? "None declared" : null),
  };
  const files = Object.keys(input).filter(k => /^attachment[1-6]_text$/.test(k) && input[k]).map(k => ({
    name: input[k.replace("_text", "_name")] || k,
    first: input[k].split(/\r?\n/, 2).join("\n").slice(0, 200),
  }));
  const saved = {
    input, preview: result.preview, summary, files, artifacts: f.artifacts,
    target: f.new_source ? null : f.target, milestone: f.milestone?.id,
    expires: Math.floor(Date.now() / 1000) + lifetime,
  };
  await env.STAGING.put("submission-previews/" + owner + "/" + id, JSON.stringify(saved));
  return id;
}

export async function savedPreview(env, owner, id) {
  insist(owner && typeof id === "string" && /^[a-f0-9-]{36}$/.test(id), "Sign in to open this preview", 403);
  const obj = await env.STAGING.get("submission-previews/" + owner + "/" + id);
  const saved = obj && await obj.json();
  insist(saved && saved.expires > Math.floor(Date.now() / 1000) && hex(saved.preview),
    "This preview expired. Open the contribution desk to prepare another.", 410);
  return saved;
}

export function previewPage(id, s) {
  const target = s.target;
  const revision = target && hex(target.revision)
    ? "<p>" + link("/records/" + url(target.id) + "/revisions/" + target.revision, "Open the exact record you are addressing") +
      "<br><span class=dim>Revision " + esc(target.revision) + "</span></p>"
    : "";
  const attachments = (s.artifacts || []).map((file, i) => {
    const upload = s.files[i];
    return "<li><strong>" + esc(upload?.name || file.purpose) + "</strong> · " + esc(file.purpose) +
      " · " + esc(file.bytes) + " bytes · " + esc(file.license) +
      (upload ? "<details><summary>File excerpt</summary><pre>" + esc(upload.first) + "</pre></details>" : "") +
      "<p class=dim>SHA-256 " + esc(file.sha256) + "</p></li>";
  });
  // Previews created before artifact metadata was available still show the supplied files.
  if (!attachments.length) for (const file of s.files)
    attachments.push("<li>" + esc(file.name) + "<pre>" + esc(file.first) + "</pre></li>");
  return page("Contribution preview", heading("Review your contribution") +
    processing +
    "<p>This preview is private. Submitting sends your work for review. " + esc(submissionPublicity) + " Your private contact address stays out of the public record.</p>" +
    revision + dl(Object.fromEntries(Object.entries(s.summary).filter(([, v]) => v))) +
    (attachments.length ? "<h2>Attached files</h2><ul>" + attachments.join("") + "</ul>" : "") +
    "<p>Check the credit, source and files before you submit. To make changes, go back to the form and preview again.</p>" +
    form("submit", hidden("saved_preview", id) +
      "<label><input required type=checkbox name=attest value=yes> I can share the prose under CC BY 4.0 and code and proofs under Apache-2.0.</label>", "Submit for review") +
    link("/contribute", "Contribution desk"), 200, {"cache-control":"private,no-store"});
}
