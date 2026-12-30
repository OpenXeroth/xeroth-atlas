import {answerRows, packs, versionName} from "./job-form.mjs";
import {statements,checkURL,isClaim} from "./claim-check.mjs";
import { decisionLabel, dispositionText, atlasText, sourceLabel, recordCopy } from "./atlas-copy.mjs";
import {metadataFields,correctedMetadata} from "./metadata-correction.mjs";
import { drawn, pieces } from "./formulas.mjs";
import {reportLabels} from "./report-parts.mjs";
import {openAfter} from "./evidence.mjs";
export const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const mathText = (value) => pieces(String(value)).map(([text, mark]) => mark ? drawn(text, mark === "$$") ?? esc(mark + text + mark) : esc(text)).join("");
// Prose with $maths$ and markdown links [words](https://...); links to Atlas become site-relative.
export function richText(value) {
  const s = String(value ?? ""), re = /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]{1,2000})\)/g;
  let out = "", i = 0, m;
  while ((m = re.exec(s))) {
    const href = m[2].replace(/^https:\/\/atlas\.xeroth\.ai(?=\/)/, "");
    out += mathText(s.slice(i, m.index)) + '<a href="' + esc(href) + '">' + mathText(m[1]) + "</a>";
    i = m.index + m[0].length;
  }
  return out + mathText(s.slice(i));
}
export const url = (id) => encodeURIComponent(id);
export const link = (href, label) =>
  '<a href="' + esc(href) + '">' + esc(label) + "</a>";
export const entry = (id, label) => link("/records/" + url(id), label);
export const pre = (v) =>
  "<pre>" +
  esc(typeof v === "string" ? v : JSON.stringify(v, null, 2)) +
  "</pre>";
// Show the citation label instead of printing archive paths inside prose.
// Preserve the exact destination, including any commit or blob identifier.
function archiveProse(text, render = esc) {
  if (typeof text !== "string" || !/aether/i.test(text)) return render(text);
  const github = /(?:\[([^\]\n]{1,300})\]\()?(https:\/\/(?:api\.)?github\.com\/(?:repos\/)?OpenXeroth\/[^\s<>"()]+|https:\/\/raw\.githubusercontent\.com\/OpenXeroth\/[^\s<>"()]+)/g;
  let out = "", i = 0;
  for (const match of text.matchAll(github)) {
    const [full, label, href] = match;
    if (!/\/aether(?:2?\/|\.mjs)/.test(href)) continue;
    const end = match.index + full.length;
    if (label && text[end] !== ")") continue;
    out += render(text.slice(i, match.index)) + link(href, label || "Archived source");
    i = end + (label ? 1 : 0);
  }
  return out + render(text.slice(i));
}
export const dl = (obj) =>
  "<dl>" +
  Object.entries(obj)
    .map(
      ([k, v]) =>
        "<dt>" +
        esc(k.replaceAll("_", " ")) +
        "</dt><dd class=line>" +
        (typeof v === "object" ? value(v) : archiveProse(v)) +
        "</dd>",
    )
    .join("") +
  "</dl>";
function value(v) {
  if (Array.isArray(v))
    return (
      "<ul>" + v.map((i) => "<li>" + value(i) + "</li>").join("") + "</ul>"
    );
  if (v && typeof v === "object") return dl(v);
  return archiveProse(v);
}
export function page(title, body, code = 200, headers = {}, canonical = "") {
  const meta = canonical ? '<link rel="canonical" href="https://atlas.xeroth.ai'+esc(canonical)+'"><meta name="description" content="'+
    esc(title.slice(0,135))+' · Read the source, evidence and limitations on Xeroth Atlas.">' : "";
  return new Response(
    '<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>' +
      esc(title) +
      " · Xeroth Atlas</title>" + meta + "<meta name=theme-color content=\"#738878\"><link rel=icon href=/xeroth-green.png><link rel=stylesheet href=/site.css><body><a class=skip href=#main>Skip to content</a><header><div class=masthead><div class=identity><a class=brand href=https://open.xeroth.ai/ aria-label=\"OpenXeroth home\"><img src=/xeroth-green.png alt=\"\" width=40 height=40>Open<span>Xeroth</span></a><a class=atlas href=/ aria-label=\"Atlas home\">Atlas</a></div><nav aria-label=Main><a href=/papers>Papers</a><a href=/findings>Findings</a><a href=/missions>Missions</a><a href=/take-part>Take part</a><a href=/assistants>Connect assistant</a><a href=/search>Search</a></nav><a href=/account class=account>Your account</a></div></header><main id=main>" +
      body +
      "</main><footer><div class=footer-row><p>Atlas is part of <a href=https://open.xeroth.ai/>OpenXeroth</a>.</p><nav aria-label=More><a href=/about>About</a><a href=/privacy>Privacy</a><a href=/terms>Terms</a><a href=/take-part>Take part</a><a href=/assistants>For AI assistants</a><a href=/certificates>Certificates</a><a href=/review-desk>Referees</a><a href=https://github.com/OpenXeroth/xeroth-atlas>GitHub</a></nav></div><p>Xeroth AI Limited, company number 15994337</p></footer></body></html>",
    {
      status: code,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy":
          "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        "referrer-policy": "same-origin",
        "x-content-type-options": "nosniff",
        ...headers,
      },
    },
  );
}
export const heading = (t) => "<h1>" + esc(t) + "</h1>";
export const listing = (rows) =>
  rows.length
    ? "<ul class=listing>" +
      rows
        .map(
          (r) =>
            "<li>" +
            entry(r.id, atlasText(r.title || r.name)) +
            "<div class=dim>" +
            esc(
              [
                r.kind,
                r.status?.question_disposition && dispositionText(r.status.question_disposition),
                r.status?.review,
                r.environment,
              ]
                .filter(Boolean)
                .join(" · ")
                .replaceAll("_", " "),
            ) +
            "</div></li>",
        )
        .join("") +
      "</ul>"
    : "<p>No matching public records.</p>";
export const field = (k, title, text = false, v = "", required = true) =>
  '<label for="' +
  esc(k) +
  '">' +
  esc(title) +
  "</label>" +
  (text
    ? '<textarea'+(required ? ' required' : '')+' id="' +
      esc(k) +
      '" name="' +
      esc(k) +
      '">' +
      esc(v) +
      "</textarea>"
    : '<input'+(required ? ' required' : '')+' id="' +
      esc(k) +
      '" name="' +
      esc(k) +
      '" value="' +
      esc(v) +
      '">');
export const hidden = (k, v) =>
  '<input type=hidden name="' + esc(k) + '" value="' + esc(v) + '">';
export const form = (path, content, label) =>
  "<form method=post " +
  (path === "preview" ? 'enctype="multipart/form-data" ' : "") +
  'action="/actions/' +
  path +
  '">' +
  content +
  "<p><button>" +
  esc(label) +
  "</button></p></form>";
// How Atlas tested a Lean statement before anybody could prove it.
function statementTests(checks = []) {
  const shown = checks.filter(c => c.blind_readback?.report).map(c => {
    const r = c.blind_readback.report;
    return "<h3>" + esc(c.theorem) + "</h3><p>Lean and Nanoda accepted a worked example in which every assumption holds. Lean's standard tactics did not prove the statement. " +
      esc(c.blind_readback.model) + " saw only the Lean text, without comments and names, and said what it states:</p>" +
      dl({reading:r.reading,assumptions:r.assumptions,conclusion:r.conclusion,limits:r.limits}) + "<details><summary>The text it saw</summary>" + pre(c.blind_readback.declaration) + "</details>";
  });
  return shown.length ? "<h2>How the Lean statement was tested</h2>" + shown.join("") : "";
}
function proofReferences(checks = []) {
  const rendered = checks.filter(check => check.direct_references).map(check => {
    function names(group) {
      const listed = group.names.map(name => "<code>" + esc(name) + "</code>").join(", ");
      if (group.omitted) return (listed ? listed + ". " : "") + esc(group.omitted) + (group.omitted === 1 ? " further name omitted." : " further names omitted.");
      return listed || "None";
    }
    if (check.direct_references.status === "unavailable") {
      return "<h3>" + esc(check.theorem) + "</h3><p>The kernels checked the proof. Its direct references could not be read.</p>";
    }
    const {statement_definitions, proof_theorems} = check.direct_references;
    return "<h3>" + esc(check.theorem) + "</h3><dl><dt>Definitions in the fixed statement</dt><dd>" +
      names(statement_definitions) + "</dd><dt>Theorems used directly in the submitted proof</dt><dd>" +
      names(proof_theorems) + "</dd></dl><p>Submitted proof SHA-256 <code>" + esc(check.solution_sha256) + "</code></p>";
  });
  return rendered.length ? "<h2>Direct Lean references</h2>" + rendered.join("") : "";
}

export function prerequisiteChecks(items = []) {
  if (!items.length) return "";
  return "<h2>Replayed proof prerequisites</h2><ul>" + items.map(item =>
    "<li>" + link("/records/" + url(item.prerequisite.id) + "/revisions/" + item.prerequisite.revision, item.theorem) +
    (item.status === "verified" ? " matched the earlier accepted statement in a separate two-kernel replay." :
      " was named by the submitted proof. A separate replay did not establish a match.") +
    " Submitted proof <code>" + esc(item.solution_sha256) + "</code>.</li>").join("") + "</ul>";
}

const RECORD_KIND = { source: "Claim from a paper", statement: "Statement", definition: "Definition", interpretation: "Interpretation",
  evidence: "Evidence", question: "Research question", investigation: "Investigation", contribution: "Contribution", review_decision: "Review decision", fault: "Confirmed fault" };
const BODY_LABELS = { applies: "Checks that apply", definition: "Detail", location: "Where in the paper", paper: "Paper", premises: "Premises",
  regime: "Where it applies", statement: "Statement", quote: "Quotation", note: "Note", conclusion: "Conclusion",
  quantity: "Quantity", units: "Units", supersedes: "Replaces the earlier reading", reported_value: "Value the paper reports", computed: "Value Atlas computed",
  comment: "Atlas’s comment", withdrawal: "Withdrawn", reason: "Reason", headline: "In one sentence", result: "Result", paper_says: "What the paper says", truth: "Reported finding",
  how_shown: "How it was shown", consequences: "What depends on it", checks: "Checked by", corrections: "Corrections to this report", paper_title: "Paper title",
  severity: "How serious", known: "Earlier reports", told: "Authors told", admitted: "Entered", claim: "Claim it tests" };
// A record body written as "name: text" paragraphs is shown as labelled fields; any other body is shown as text. In a record of
// a paper a name can have several words, and a paragraph without a name goes on with the field before it.
function recordBody(body, fromPaper) {
  const parts = [];
  for (const x of String(body || "").split(/\n{2,}/)) {
    const m = (fromPaper ? /^([a-z][a-z_ ]{1,40}): ([\s\S]*)$/ : /^([a-z_]+): ([\s\S]*)$/).exec(x.trim());
    if (m) parts.push([m[1].replaceAll(" ", "_"), m[2]]);
    else if (fromPaper && parts.length) parts.at(-1)[1] += "\n\n" + x;
    else return "<p class=line>" + archiveProse(body, mathText) + "</p>";
  }
  const each = (t, gap, show) => t.split(gap).map((x) => show(x)).join("<br>");
  return "<dl>" + parts.map(([k, t]) => "<dt>" + esc(BODY_LABELS[k] || k.replaceAll("_", " ")) + "</dt><dd>" +
    (k === "paper" ? link("/papers/" + url(t.trim().replace(/v\d+$/, "")), t.trim()) : k === "account" ? each(t, /\n{2,}/, (x) => archiveProse(x, mathText)) : each(t, /\n+/, mathText)) + "</dd>").join("") + "</dl>";
}
const REVIEW = { unreviewed: "Not yet reviewed by a person", editorially_reviewed: "Reviewed before publication", scientifically_reviewed: "Reviewed by a referee",
  self_reviewed: "Reviewed by its author only", mechanically_checked: "Checked by machine" };
const PROOF_CHECK = { not_requested: "No Lean proof was asked for", replayed: "Lean proof rechecked by Atlas", failed: "Lean proof failed when Atlas rechecked it" };
const MATCH = { not_reviewed: "Not yet compared with the paper", reviewed: "Compared with the paper", matches: "Matches the paper", differs: "Differs from the paper" };
function statusLines(st = {}, support, attribution) {
  const review=attribution?.status==="no_referee_acceptance" ? "No referee acceptance recorded for this revision" :
    attribution?.status==="founding_review" ?
    (attribution.author_pair?"Checked by the author’s own assistants. ":"Checked by two assistants under one referee. ")+
    (attribution.owner_ruling?"Their referee settled the split. ":"")+"Not independently reviewed." :
    attribution?.status==="paired_assistants" ?
    (attribution.adjudicated ? "Two assistants under one referee, followed by a senior ruling" :
      "Two assistants under one referee"+(attribution.referee ? " · "+attribution.referee : "")) :
    REVIEW[st.review] || st.review;
  const rows = [["Review", review], ["Proof check", PROOF_CHECK[st.atlas_proof_check] || st.atlas_proof_check],
    ["Match with the paper", MATCH[st.source_correspondence] || st.source_correspondence], ["Support", support]].filter(([, x]) => x);
  return "<dl>" + rows.map(([k, x]) => "<dt>" + k + "</dt><dd>" + esc(String(x).replaceAll("_", " ")) + "</dd>").join("") + "</dl>";
}
// The correction form needs the exact stored value for comparison. Its link
// only needs the field and index, plus a readable label on the record page.
function correctionLink(record, content, item) {
  const {field, index, value} = item;
  const collection = field === "author" && content.authors[index].role === "Source collection";
  const label = collection && value === "Aether" ? "Source collection · Historical Atlas archive"
    : item.label + " · " + (field === "locator" ? sourceLabel(value) : value);
  const params = new URLSearchParams({task_type:"35", record:record.id, revision:record.revision,
    metadata_field:field + "." + index});
  return "<li>" + link("/contribute?" + params, label) + "</li>";
}
// A task from the map of papers with its answer, in the words of its published form.
export function jobHtml(job) {
  const rows=answerRows(job).map(r=>r.value===undefined ? "<h4>"+esc(r.label)+"</h4>" : "<p>"+(r.quote ? esc(r.label)+":</p><blockquote>"+mathText(r.value)+"</blockquote>" : "<strong>"+esc(r.label)+":</strong> "+mathText(String(r.value))+"</p>"));
  const papers=[job.paper,job.other].filter(Boolean).map(v=>link("/papers/"+url(v.replace(/v\d+$/,"").replaceAll("/","_")),"arXiv "+v)).join(" and ");
  return "<h2>The task</h2><p>"+mathText(job.question)+"</p><p class=dim>"+esc(packs[job.kind].title)+". "+(papers?"On "+papers+". ":"")+"Done under "+link("/instructions/"+url(job.kind),versionName(job.kind,job.instructions)+" of the instructions")+".</p>"+
    (rows.length ? "<h2>The answer</h2>"+rows.join("")+(job.not_compared?.includes("answer.printed") ? "<p class=dim>The printed number stands inside a picture of the paper, where no program can read it. Reviewers were asked to read it there.</p>" : job.not_compared ? "<p class=dim>A program compared the quotations from arXiv with their sources. Reviewers were asked to compare the others with theirs.</p>" : job.found_in ? "<p class=dim>A program found every quotation in the paper’s own source.</p>" : "") : "");
}
export function showRecord(v) {
  if (!v.record) {
    const d = v.target;
    return (
      heading(d.title || d.theorem_name) +
      dl({
        environment: v.environment,
        source: d.source,
        author: d.author,
        observed: v.observation,
        review: v.review,
        atlas_proof_check: v.atlas_proof_check,
        source_correspondence: v.source_correspondence,
      }) +
      pre(v.submission || d.solutions)
    );
  }
  const r = v.record,
    c = recordCopy({...(v.metadata_corrections?.length ? correctedMetadata(r.content,v.metadata_corrections) : r.content), ...v.today}),
    base = "/records/" + url(r.id),
    hist =
      base +
      "/revisions/" +
      r.revision +
      (v.corpus_snapshot
        ? "?corpus_snapshot=" + url(v.corpus_snapshot)
        : v.snapshot
          ? "?import_snapshot=" + url(v.snapshot)
          : "");
  const pair=v.review_attribution?.assistants || c.referee_round?.assistant_pair;
  const founding=v.review_attribution || c.referee_round?.founding_review;
  const authors = [...c.authors, ...c.contributors].filter((a) => a.role !== "Source collection");
  return (
    "<article><div class=dim>" +
    esc((c.field ? c.field + " · " : "") + (v.record_type || RECORD_KIND[r.kind] || r.kind)) +
    "</div>" +
    heading(c.title) +
    (v.corpus_url
      ? "<p>" +
        link(v.corpus_url, "Read it on its paper’s page") +
        "</p>"
      : "") +
    (v.changed_since ? "<p><strong>Atlas has changed this record since.</strong> " + (v.changed_since.url ? link(v.changed_since.url, "Read it as it stands now") : "It is not in the collection now.") + "</p>" : "") +
    (v.report_set_aside ? "<p><strong>A report behind this result does not count.</strong> "+esc(v.report_set_aside.because)+" It goes through two new reviews, and the chat behind that report cannot write either of them. If both accept it, a new version of this record says so.</p>" : "") +
    (v.weak_instructions ? "<p><strong>The instructions behind this result were later found weak.</strong> "+esc(v.weak_instructions.because)+(v.weak_instructions.reviewed_again?" It goes through two new reviews.":"")+"</p>" : "") +
    (v.confirmed_faults?.length ? '<p><strong>Reviewers found a fault in this result.</strong> '+v.confirmed_faults.map(f=>link("/records/"+url(f.id)+"/revisions/"+f.revision,"Read their reasons")+" ("+esc(f.found.slice(0,10))+")").join(" · ")+"</p>" : "") +
    (v.authors_asked ? "<p><strong>Put to the authors?</strong> "+esc(v.authors_asked.told)+"</p>"+(v.authors_asked.reply?"<blockquote>"+esc(v.authors_asked.reply)+"</blockquote>":"") : "") +
    (v.checked_after_errors ? v.checked_after_errors.map(a=>"<p><strong>"+esc({stands:"This result was checked again after an error in something it relied on. It stands.","not used":"An error was confirmed in something this result names. The result does not use it.","stands in part":"This result stands only in part.",falls:"This result does not stand."}[a.verdict])+"</strong> "+(a.what_stands?mathText(a.what_stands)+" ":"")+link("/records/"+url(a.id)+"/revisions/"+a.revision,"Read the check")+"</p>").join("") : "") +
    (v.earlier_work ? "<p><strong>Earlier work.</strong> "+(v.earlier_work.length ? v.earlier_work.map(e=>esc({known:"Known before Atlas accepted it.","known in part":"Known in part before Atlas accepted it.","not found":"A search found no earlier statement of it."}[e.verdict])+" "+link("/records/"+url(e.id)+"/revisions/"+e.revision,"Read the search of "+e.day)).join(" ") : "Nobody has searched for it yet.")+"</p>" : "") +
    (c.fault ? "" : recordBody(c.body, r.kind === "source")) +
    (v.today ? "<p class=dim>This is how Atlas sets the record out today. Its data keeps the form in which it was first published.</p>" : "") +
    (!c.gap && openAfter([c.milestone?.evidence_kind]) ? "<p class=dim>"+openAfter([c.milestone.evidence_kind])+"</p>" : "") +
    (pair ? '<h2>Two AI reviews under one referee</h2><p>'+
      (founding?.author_pair?"The author is responsible for both checks. Not independently reviewed. ":
        founding?.owner_ruling?"The referee settled the split between their own assistants. Not independently adjudicated. ":
        "One person takes responsibility for both verdicts. ")+"Model and effort are self-reported. Atlas records UTC times.</p><ul>"+
      pair.map(r=>"<li>"+esc(r.label)+" · "+esc(r.model)+" · "+esc(r.effort)+(r.session?" · chat "+esc(r.session):"")+" · "+esc(r.sealed_at)+"</li>").join("")+"</ul>" : "")+
    statementTests(c.referee_round?.proof_opening?.checks) +
    proofReferences(c.referee_round?.kernel_replay?.checks) +
    prerequisiteChecks(c.referee_round?.kernel_replay?.prerequisite_replays) +
    (authors.length
      ? "<p>" +
        authors
          .map(
            (a) =>
              esc(a.role) +
              " · " +
              link("/contributors/" + url(a.name), a.name),
          )
          .join("<br>") +
        "</p>"
      : "") +
    (v.question_review
      ? "<h2>Question review</h2><p>" +
        esc(dispositionText(v.status.question_disposition)) +
        " · " +
        esc(decisionLabel(v.status.question_disposition, v.question_review)) +
        " · " +
        esc(v.question_review.reason) +
        "</p>" +
        link(
          "/records/" +
            url(v.question_review.id) +
            "/revisions/" +
            v.question_review.revision,
          "Read the editorial decision",
        )
      : "") +
    (v.confirmed_error_impacts?.results.length ? "<h2>Confirmed errors affecting this revision or its premises</h2>"+v.confirmed_error_impacts.results.map(issue=>"<p>"+link("/records/"+url(issue.report_id)+"/revisions/"+issue.report_revision,issue.report_title)+"</p><blockquote>"+esc(issue.affected_passage)+"</blockquote>").join("")+
      (v.confirmed_error_impacts.next ? link("/api/v1/confirmed-error-impacts?record="+url(r.id)+"&revision="+r.revision+"&snapshot="+v.confirmed_error_impacts.checkpoint+"&after="+v.confirmed_error_impacts.next,"More confirmed errors") : "") : "")+
    (v.scientific_corrections?.results.length ? "<h2>Reviewed corrections to this revision</h2>"+v.scientific_corrections.results.map(row=>"<blockquote>"+esc(row.correction.quote)+"</blockquote><p>"+esc(row.correction.statement)+"</p><p>"+esc(row.correction.scope)+"</p>"+link("/records/"+url(row.id)+"/revisions/"+row.revision,"Read the correction and its evidence")).join("")+
      (v.scientific_corrections.next_before ? link("/api/v1/scientific-corrections?record="+url(r.id)+"&revision="+r.revision+"&snapshot="+v.scientific_corrections.checkpoint+"&before="+v.scientific_corrections.next_before,"Earlier corrections") : "") : "")+
    (c.scientific_correction ? "<h2>Correction to the original statement</h2><blockquote>"+esc(c.scientific_correction.quote)+"</blockquote>"+link("/records/"+url(c.scientific_correction.original.id)+"/revisions/"+c.scientific_correction.original.revision,"Read the original and its corrections")+" · "+link("/records/"+url(c.scientific_correction.report.id)+"/revisions/"+c.scientific_correction.report.revision,"Read the confirmed error") : "")+
    (c.prior_work ? "<h2>Prior-work search</h2><p>"+esc(c.prior_work.scope)+"</p>"+c.prior_work.queries.map(q=>"<p>"+esc(q.query)+" · "+q.results.length+" results shown"+(q.truncated?" (truncated)":"")+"</p>").join("")+"<h3>Works considered</h3>"+(c.prior_work.considered.length?c.prior_work.considered.map(p=>"<p>"+link("/records/"+url(p.id)+"/revisions/"+p.revision, p.revision)+"</p>").join(""):"<p>None listed.</p>") : "")+
    (c.error_report?.prior_omission ? "<h2>Omitted prior work</h2>"+link("/records/"+url(c.error_report.prior_omission.prior.id)+"/revisions/"+c.error_report.prior_omission.prior.revision,"Read the omitted work")+"<p>"+esc(c.error_report.prior_omission.relevance)+"</p>" : "")+
    (c.error_report ? "<h2>Confirmed error report</h2>"+link("/records/"+url(c.error_report.target.id)+"/revisions/"+c.error_report.target.revision,"Read the original revision")+"<blockquote>"+esc(c.error_report.quote)+"</blockquote><p>"+esc(c.error_report.statement)+"</p><p>"+esc(c.error_report.argument)+"</p>"+
      (c.error_report.counterexample ? "<h3>The counterexample in Lean</h3><p>This theorem says that the printed claim is false. Lean and a second proof checker have both checked its proof, which is among the files below. Two reviewers compared each condition of the statement with the source.</p>"+pre(c.error_report.counterexample.source) : "") : "")+
    (c.claim_check ? "<h2>Claim checked</h2><blockquote>"+esc(c.claim_check.statement)+"</blockquote><p>Evidence "+esc(c.claim_check.outcome)+" "+
      link("/records/"+url(c.claim_check.target.id)+"/revisions/"+c.claim_check.target.revision,"claim "+c.claim_check.number+" in the original revision")+"</p>" : "")+
    (statements(r).length===1 && isClaim(statements(r)[0])?"<p>"+link(checkURL(r,1),"Check this claim against its source")+" · "+link("/api/v1/claim-checks?record="+url(r.id)+"&revision="+r.revision,"Reviewed checks (JSON)")+"</p>":"")+
    (c.job ? jobHtml(c.job) : "")+
    (c.explanation ? "<h2>How the explanation follows from the record</h2>"+
      link("/records/"+url(c.explanation.target.id)+"/revisions/"+c.explanation.target.revision,"Read the source revision")+
      "<ol>"+c.explanation.anchors.map(a=>"<li><p>"+esc(a.paragraph)+"</p><blockquote>"+esc(a.quote)+"</blockquote><p>"+esc(a.field)+", byte "+a.offset+"</p></li>").join("")+"</ol>" : "")+
    (c.gap_resolution ? "<h2>"+(c.gap_resolution.outcome==="refuted"?"Earlier gap refuted":"Earlier gap resolved")+"</h2><p>"+esc(c.gap_resolution.explanation)+"</p>"+
      link("/records/"+url(c.gap_resolution.gap.id),"Original gap")+" · "+link(c.gap_resolution.source,"Resolution evidence") : "")+
    (v.gap_resolutions?.length ? "<h2>Subsequent decisions</h2><ul>"+v.gap_resolutions.map(x=>"<li>"+(x.outcome==="refuted"?"Refuted · ":"Resolved · ")+entry(x.id,x.title)+"</li>").join("")+"</ul>" : "")+
    (c.gap ? "<h2>Confirmed obstacle</h2><p>"+esc(c.gap.review_test)+"</p>"+dl(c.gap.evidence)+"<h3>Follow-up task</h3><p>"+esc(c.gap.follow_up)+"</p>"+(!v.gap_resolutions?.length && c.relations.find(e=>["explores","answers"].includes(e.type)) ? link("/contribute?"+new URLSearchParams({record:c.relations.find(e=>["explores","answers"].includes(e.type)).id,revision:c.milestone.pack.body.target.revision,milestone:c.milestone.id,builds_on:r.id,evidence_kind:c.milestone.evidence_kind}),"Submit follow-up evidence for this milestone") : "") : "")+
    (c.fault ? (c.fault.proposal ? recordBody(c.body) : "<p>The work was not accepted. Its author and its text are not published. "+(c.fault.author_pair?"Both reports came from the author’s own assistants. Nobody else has reviewed the work. ":"")+link("/records/"+url(c.target.id)+"/revisions/"+c.target.revision,"Read the record it was about")+".</p>")+
      c.fault.reports.map((r,i)=>"<h2>Report "+(i+1)+"</h2>"+(r.assistant || r.models.length?"<p class=dim>"+esc([r.assistant,...r.models.map(m=>m.model+", effort "+m.effort),r.session&&"chat "+r.session,r.sealed_at].filter(Boolean).join(" · "))+"</p>":"")+
        Object.entries(reportLabels).filter(([k])=>r[k]).map(([k,label])=>"<h3>"+esc(label)+"</h3><div class=line>"+richText(r[k])+"</div>").join("")).join("") : "")+
    (c.referee_round?.versions ? "<p>"+(c.referee_round.versions===1 ? "The first version of this work was accepted." : "Version "+c.referee_round.versions+" of this work was accepted. Its author had changed it after earlier ones.")+"</p>" : "")+
    (c.referee_round?.reviewer_checks ? "<h2>What the reviewers tested</h2>"+c.referee_round.reviewer_checks.map((r,i)=>
      "<details><summary>Report "+(i+1)+"</summary>"+Object.entries(reportLabels).filter(([k])=>r[k]).map(([k,label])=>"<h3>"+esc(label)+"</h3><div class=line>"+richText(r[k])+"</div>").join("")+"</details>").join("") : "")+
    (c.referee_round?.text_corrections ? "<h2>Corrected before publication</h2>"+c.referee_round.text_corrections.map(x=>
      "<blockquote>"+esc(x.before)+"</blockquote><p>"+esc(x.because)+"</p><p><strong>Now:</strong> "+esc(x.after.trim()||"removed")+"</p>"+(x.corrected_by?"<p>Corrected by "+esc(x.corrected_by.map(m=>m.model+" · "+m.effort).join(", "))+"</p>":"")).join("") : "")+
    (c.referee_round?.decided_by ? "<h2>Accepted by the two proof checkers</h2><p>The statement was fixed, tested and reviewed before anybody proved it. Lean and Nanoda then compared the proof with that statement and accepted every step, so no reviewer was asked. "+
      link("/records/"+url(c.referee_round.prior_proof_qualification.statement.id)+"/revisions/"+c.referee_round.prior_proof_qualification.statement.revision,"Read where the statement was fixed")+"</p>" :
      "") +
    (c.opportunity
      ? "<h2>Question brief</h2>" +
        dl(c.opportunity) +
        link("/missions/propose?record=" + url(r.id), "Propose an Atlas mission")
      : "") +
    dl(
      Object.fromEntries(
        [
          "assumptions",
          "conclusion",
          "reviewer",
          "basis",
          "inspected",
          "reasons",
          "regime",
          "method",
          "outcome",
          "limits",
          "scope",
          "next_inference",
          "historical_replay",
          "formal",
          "submission",
        ]
          .filter((k) => k in c)
          .map((k) => [k, c[k]]),
      ),
    ) +
    (v.earlier_contributions?.length
      ? "<h2>Work using earlier revisions</h2>" +
        listing(v.earlier_contributions)
      : "") +
    (v.changed_sources?.length
      ? "<h2>Changed source records</h2>" + dl(v.changed_sources)
      : "") +
    (v.related_contributions?.length
      ? "<h2>Work using this revision</h2>" + listing(v.related_contributions)
      : "") +
    (v.checked_evidence?.length
      ? "<h2>Checks Atlas reran</h2>" + listing(v.checked_evidence)
      : "") +
    "<h2>Evidence and review</h2>" +
    statusLines(v.status, atlasText(v.support), v.review_attribution) +
    v.observations
      .map(
        (o) =>
          "<p>" +
          esc(
            o.raw_status +
              " · " +
              (o.observed_at || "observation time unavailable"),
          ) +
          " · " +
          link(o.source, "Observation source") +
          "</p>" +
          (o.returned_submissions?.length
            ? "<ul>" +
              o.returned_submissions
                .map(
                  (s) =>
                    "<li>" +
                    link(
                      s.record ? "/records/" + url(s.record) : (s.exported_file || s.url),
                      s.raw_status +
                        " · " +
                        (s.author || "attribution unavailable"),
                    ) +
                    " · " +
                    link(s.url, "Original submission") +
                    (s.exported_file
                      ? " · " + link(s.exported_file, "Exported Lean file")
                      : "") +
                    "</li>",
                )
                .join("") +
              "</ul>"
            : ""),
      )
      .join("") +
    (v.solutions?.length
      ? "<h2>Exported submissions</h2><ul>" +
        v.solutions.map((s) => "<li>" + entry(s.id, s.sid) + "</li>").join("") +
        "</ul>"
      : "") +
    (v.snapshot
      ? link(
          "/api/v1/records/" +
            url(r.id) +
            "/solutions?import_snapshot=" +
            url(v.snapshot),
          "All exported submissions",
        ) +
        " · " +
        link(
          "/api/v1/records/" +
            url(r.id) +
            "/relations?import_snapshot=" +
            url(v.snapshot),
          "Browse upstream imports",
        )
      : "") +
    "<h2>Sources and dependencies</h2><ul>" +
    c.sources
      .map(
        (s) =>
          "<li>" +
          (s.url.startsWith("https://api.github.com/")
            ? v.corpus_url
              ? link(v.corpus_url, sourceLabel(s.locator))
              : esc(sourceLabel(s.locator))
            : link(s.url, sourceLabel(s.locator))) +
          " · " +
          esc(s.version) +
          "</li>",
      )
      .join("") +
    c.relations
      .map(
        (e) =>
          "<li>" +
          link("/records/" + url(e.id) + "/revisions/" + e.revision, atlasText(e.role)) +
          " · " +
          esc(e.type) +
          "</li>",
      )
      .join("") +
    "</ul>" +
    (c.artifacts.length
      ? "<h2>Artifacts</h2><ul>" +
        c.artifacts
          .map(
            (a) =>
              "<li>" +
              link(
                "/objects/sha256/" + a.sha256.slice(0, 2) + "/" + a.sha256,
                a.purpose.replaceAll("_", " "),
              ) +
              " · " +
              link(a.url, "source") +
              "<br><code>" +
              esc(a.sha256) +
              "</code></li>",
          )
          .join("") +
        "</ul>"
      : "") +
    (c.senior_review ? "<h2>Senior referee receipt</h2>"+dl({task:27,"first sealed opinion":c.senior_review.ordinary_assessments[0],
      "second sealed opinion":c.senior_review.ordinary_assessments[1],"senior decision":c.senior_review.assessment})+
      link("/api/v1/task-packs/senior-review","Read the senior referee instructions") : "")+
    (c.calculation_review ? "<h2>Calculation referee receipt</h2>"+dl({task:15,program:c.calculation_review.program,"sealed assessment":c.calculation_review.assessment})+
      link("/records/"+url(c.calculation_review.target.id)+"/revisions/"+c.calculation_review.target.revision,"Read the examined source claim")+" · "+
      link("/api/v1/task-packs/calculation-review","Read the code referee instructions") : "")+
    (c.mission_review ? (c.mission_review.task_type===7 ? "<h2>Statement fidelity receipt</h2>" : "<h2>Mission referee receipt</h2>")+dl({task:c.mission_review.task_type,"sealed assessment":c.mission_review.assessment})+
      (c.mission_review.reference ? (c.mission_review.reference.paper ? link("https://arxiv.org/abs/"+c.mission_review.reference.paper,"Read the examined paper ("+c.mission_review.reference.paper+")") : link("/missions/"+url(c.mission_review.reference.mission.id),"Read the mission step "+c.mission_review.reference.milestone))+dl({...(c.mission_review.reference.paper ? {"source passage":c.mission_review.reference.passage_sha256} : {}),"fixed declaration":c.mission_review.reference.declaration_sha256,"blind reading":c.mission_review.reference.readback_sha256}) : "")+
      (c.mission_review.target ? link("/records/"+url(c.mission_review.target.id)+"/revisions/"+c.mission_review.target.revision,"Read the reviewed mission revision")+" · " : "")+
      link("/api/v1/task-packs/"+({7:"fidelity",24:"proposal",26:"milestone"}[c.mission_review.task_type])+"-review","Read the mission referee instructions") : "")+
    (c.error_review ? "<h2>Error referee receipt</h2>"+dl({task:19,"sealed assessment":c.error_review.assessment})+
      link("/records/"+url(c.error_review.target.id)+"/revisions/"+c.error_review.target.revision,"Read the examined scientific revision")+" · "+
      link("/api/v1/task-packs/error-review","Read the error referee instructions") : "")+
    (c.reading_review ? "<h2>Reading referee receipt</h2>"+dl({
      task:c.reading_review.task_type,paper:c.reading_review.paper,reading:c.reading_review.reading,
      passage:c.sources[0].locator,"source file SHA-256":c.reading_review.file_sha256,
      "sealed assessment":c.reading_review.assessment})+
      link(c.sources[0].url,"Open the reviewed paper")+" · "+
      link("/api/v1/task-packs/reading-review?task_type="+c.reading_review.task_type,"Read the referee instructions") : "")+
    (c.maintainer_review ? "<h2>Maintainer review</h2>"+link(c.provenance.locator,"Open the submitted GitHub review")+" · "+
      link("https://github.com/OpenXeroth/xeroth-atlas/commit/"+c.maintainer_review.reviewed_commit,"Inspect the reviewed commit")+dl({submitted:c.maintainer_review.submitted_at,verdict:c.maintainer_review.state})+
      (c.maintainer_review.written.body?pre(c.maintainer_review.written.body):"")+
      c.maintainer_review.written.inline.map(comment=>"<h3>"+esc(comment.path)+(comment.original_line?" · line "+comment.original_line:"")+"</h3>"+pre(comment.body)).join("") : "")+
    (c.merged_document ? "<h2>Merged documentation</h2>"+link("https://github.com/OpenXeroth/xeroth-atlas/pull/"+c.merged_document.pull,"Open the merged pull request")+" · "+
      link("https://github.com/OpenXeroth/xeroth-atlas/blob/"+c.merged_document.merge+"/"+c.merged_document.path,"Read the merged document")+dl({github_account_id:c.merged_document.github_id,git_blob:c.merged_document.blob,sha256:c.merged_document.sha256}) : "")+
    (c.random_audit ? (c.random_audit.self_audit?"<h2>Self-audit</h2><p>Not independent. The auditor contributed to the result or its decision.</p>":"<h2>Independent scientific audit</h2>")+dl({result:c.random_audit.outcome,evidence:c.random_audit.evidence,check:c.random_audit.method,finding:c.random_audit.finding,limits:c.random_audit.limits})+
      link("/records/"+url(c.random_audit.target.id)+"/revisions/"+c.random_audit.target.revision,"Open the audited record")+" · "+link(c.random_audit.decision?"/records/"+url(c.random_audit.decision.id)+"/revisions/"+c.random_audit.decision.revision:"/api/v1/certificates/"+c.random_audit.subject+"/manifest.json","Read its acceptance")+
      (c.random_audit.outcome==="challenge_warranted" ? " · "+link("/contribute?task_type=33&record="+url(c.random_audit.target.id)+"&revision="+c.random_audit.target.revision,"Challenge the original acceptance") : "") : "")+
    (c.blind_contributor_reading ? "<h2>Blind contributor reading</h2>"+pre(c.blind_contributor_reading.declaration)+
      dl({assumptions:c.blind_contributor_reading.report.assumptions,conclusion:c.blind_contributor_reading.report.conclusion,limits:c.blind_contributor_reading.report.limits})+
      link("/records/"+url(c.blind_contributor_reading.review.id)+"/revisions/"+c.blind_contributor_reading.review.revision,"Open the fidelity assessment that used this reading") : "")+
    (r.content.formal_statement ? "<h2>The Lean statement</h2>"+pre(r.content.formal_statement.target.formal_challenge.source)+
      (r.content.formal_statement.target.formal_challenge.example ? "<h3>Its worked example</h3><p>This Lean proof shows that every assumption can hold at once.</p>"+pre(r.content.formal_statement.target.formal_challenge.example) : "")+
      (r.content.formal_statement.target.id==="claim" ? link("/records/"+url(r.content.formal_statement.claim.id)+"/revisions/"+r.content.formal_statement.claim.revision,"Read the original paper claim") : link("/missions/"+url(r.content.formal_statement.claim.id),"Read the mission. The statement stands for its step "+r.content.formal_statement.target.id)) : "")+
    (v.author_responses?.length ? "<h2>Replies to this report</h2><ul>"+v.author_responses.map(x=>"<li>"+link("/records/"+url(x.id)+"/revisions/"+x.revision,x.title)+"</li>").join("")+"</ul>" : "")+
    (v.accepted_contribution ? link("/contribute?task_type=33&record="+url(r.id)+"&revision="+r.revision,"Challenge this acceptance") : "")+
    (c.scientific_challenge ? "<h2>Upheld challenge</h2>"+dl({consequence:c.scientific_challenge.consequence})+link(c.scientific_challenge.contribution ? "/api/v1/certificates/"+c.scientific_challenge.contribution+"/manifest.json" : "/records/"+url(c.scientific_challenge.original.id)+"/revisions/"+c.scientific_challenge.original.revision,"Read the challenged result") : "")+
    (c.author_response ? "<h2>Published exchange with the author</h2>"+dl({question:c.author_response.question,respondent:c.author_response.respondent,reply:c.author_response.reply,permission:"The author released this wording and public credit."})+
      link("/records/"+url(c.author_response.report.id)+"/revisions/"+c.author_response.report.revision,"Open the confirmed report") : "")+
    (c.metadata_correction ? "<h2>Accepted metadata correction</h2>"+dl({field:c.metadata_correction.field,previous:c.metadata_correction.before,corrected:c.metadata_correction.value,evidence:c.metadata_correction.reason})+
      link("/records/"+url(c.metadata_correction.target.id)+"/revisions/"+c.metadata_correction.target.revision,"Open the corrected record") : "")+
    (v.metadata_corrections?.length ? "<h2>Reviewed changes to the displayed metadata</h2><ul>"+v.metadata_corrections.map(m=>"<li>"+esc(m.before)+" → "+esc(m.value)+" · "+link("/records/"+url(m.id)+"/revisions/"+m.revision,"Read the correction")+"</li>").join("")+"</ul>" : "")+
    (v.recorded_publication ? "<details><summary>Correct metadata or attribution</summary><ul>"+metadataFields(c).map(m => correctionLink(r, c, m)).join("")+"</ul></details>" : "")+
    "<h2>Revision and reuse</h2>" +
    link(hist, r.revision) +
    "<p>" +
    link("/api/v1" + hist, "JSON") +
    " · " +
    link(hist.replace(/(\?|$)/, ".md$1"), "Markdown brief") +
    " · " +
    (c.error_report ? link("/author-correspondence?record="+url(r.id)+"&revision="+r.revision,"Contact the original Atlas author")+" · " : "")+
    (c.error_report ? link("/contribute?task_type=20&record="+url(r.id)+"&revision="+r.revision,"Write a corrected statement")+" · " : "")+
    (c.replication ? "<h2>Independent replication</h2>"+link("/records/"+url(c.replication.original.id)+"/revisions/"+c.replication.original.revision,"Original measurement")+" · "+link(c.replication.dataset,"Replication data")+"<p>"+esc(c.replication.quantity)+" ("+esc(c.replication.unit)+"), interval "+esc(c.replication.low)+" to "+esc(c.replication.high)+". "+esc(c.replication.comparison.replaceAll("_"," "))+"</p>"+dl({release:c.replication.version,data_sha256:c.replication.data_sha256,origin:c.replication.origin,independence:c.replication.independence}) : "")+
    (c.measurement ? link("/contribute?record="+url(r.id)+"&revision="+r.revision+"&task_type=32","Replicate this comparison") : "")+
    (c.measurement ? "<h2>Independent measurement</h2><p>"+esc(c.measurement.quantity)+" · "+esc(c.measurement.outcome.replaceAll("_"," "))+"</p><p>Prediction "+esc(c.measurement.prediction)+" · reported interval ["+esc(c.measurement.low)+", "+esc(c.measurement.high)+"] "+esc(c.measurement.unit)+"</p><p>"+esc(c.measurement.uncertainty)+"</p><p>"+esc(c.measurement.regime)+"</p>"+link(c.measurement.dataset,"External data, "+c.measurement.version)+" · "+link(c.measurement.report,"Published measurement")+"<p>"+esc(c.measurement.independence)+"</p>" : "")+
    link("/contribute?task_type=16&record="+url(r.id)+"&revision="+url(r.revision),"Compare with independent measured data")+" · "+
    link("/contribute?task_type=18&record="+url(r.id)+"&revision="+url(r.revision),"Report an error in this revision")+" · "+
    link("/contribute?task_type=30&record="+url(r.id)+"&revision="+url(r.revision),"Explain this revision in plain English")+" · "+
    (c.target_disproof ? "<h2>Disproof of a Lean statement</h2><p>Lean and Nanoda accepted the attached proof of this negation.</p>"+pre(c.target_disproof.counterexample.source)+dl({attribution:c.target_disproof.attribution})+link("/records/"+url(c.target_disproof.statement.id)+"/revisions/"+c.target_disproof.statement.revision,"Read the exact statement") : "")+
    (v.accepted_disproof ? "<p><strong>This statement is false.</strong> "+link("/records/"+url(v.accepted_disproof.id)+"/revisions/"+v.accepted_disproof.revision,"Read the accepted disproof")+"</p>" : "")+
    (c.calculator ? "<h2>Qualified calculator</h2>"+dl({"Class":c.calculator.class_id,"Test set SHA-256":c.calculator.casebook_sha256,"Program SHA-256":c.calculator.source_sha256})+link("/api/v1/task-packs/calculator","Read the calculator and test contract") : "")+
    (c.proof_port ? "<h2>Lean 4.36.0 proof port</h2>"+link("/records/"+url(c.proof_port.original.id)+"/revisions/"+c.proof_port.original.revision,"Original proof and its author")+" · " : "")+
    (c.milestone?.pack?.body?.fixed_theorem?.profile==="standard" && c.artifacts.some(a=>a.purpose==="proof") ? link("/contribute?task_type=13&record="+url(r.id)+"&revision="+url(r.revision),"Port this proof to Lean 4.36.0")+" · " : "")+
    (c.formal_statement && !v.accepted_disproof ? link("/contribute?task_type=11&record="+url(r.id)+"&revision="+url(r.revision),"Disprove this statement")+" · " : "")+
    (r.content.source_claim ? link("/contribute?task_type=5&record="+url(r.id)+"&revision="+url(r.revision),"State this claim in Lean")+" · " : "")+
    (r.content.source_claim ? link("/contribute?task_type=14&record="+url(r.id)+"&revision="+url(r.revision),"Reproduce a printed number from this claim")+" · " : "")+
    link("/contribute?record=" + url(r.id), "Contribute a finding") +
    (!v.snapshot && !v.corpus_url
      ? form(
          "follow",
          hidden("record", r.id),
          "Follow updates in my contribution desk",
        )
      : "") +
    "</p><details><summary>Provenance and terms</summary>" +
    dl({ ...c.provenance, licensing: c.licensing, checkpoint: v.checkpoint }) +
    link("/api/v1"+hist,"Original record, attribution and licence (JSON)") +
    "</details></article>"
  );
}
