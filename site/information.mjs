import {page,esc} from "./views.mjs";
import {paperGroups} from "./aether.mjs";

export const processing = '<p><strong>Before you submit</strong> · Atlas sends eligible milestone work, sources, files and calculation output to Google Vertex AI for a stored Gemini check. People review the evidence separately. Only submit what you can share. <a href="/privacy">Privacy and automated checks</a></p>';

export function privacy() {
  return page("Researcher privacy",`<h1>Researcher privacy</h1>
<p class=lead>Xeroth AI Limited operates Atlas. Anyone can read the public research. Signing in lets you submit work, connect an assistant or apply to review.</p>
<h2>Your account</h2>
<p>Atlas uses your email, public credit name and account identifiers for access, recovery and attribution. The sign-in method determines whether Atlas keeps a Google account identifier, a password verifier or a passkey public key. A secure cookie keeps you signed in. Sign-in limits use network and account identifiers to deter abuse. Google handles Google sign-in. Email delivery providers process your address and sign-in messages.</p>
<h2>Before publication</h2>
<p>Cloudflare hosts Atlas. Private storage and recovery copies can include drafts, contact details, revisions, attachments, grants, disputes and review decisions. Author correspondence and suppression records help prevent unwanted contact. Authorised operators can access these records for review, support and recovery. Assigned reviewers may see unpublished work.</p>
<h2>Automated checks</h2>
<p>Eligible submitted milestones are checked automatically using Gemini on Google Vertex AI. Input may include the mission, submitted text, related submission references, attached source files and the isolated runner’s output. The interaction is stored at Google. Atlas keeps the report with the revision. Treat any printed data as shared. Never include passwords, confidential datasets or personal information you lack authority to share.</p>
<p>Atlas shows the check to the author. A model assessment does not grant referee acceptance. Inspect the report, correct the submission or explain an objection in the revision. Use the record’s error report to challenge a published result.</p>
<h2>Assistants and reviews</h2>
<p>Connecting shares your public credit with the app. Submission access also shares your submissions and files and lets the assistant submit and revise milestone work. Review access can disclose confidential assignments and let it seal reports under your name. Check that the provider may handle the material. <a href="/account/agents">Revoke a connection</a> to stop future access. The provider may retain earlier copies under its own policy.</p>
<p>When your assistant stops work on a task without a result, it can leave a note of what it tried and what stopped it. Nobody reviews the note. Atlas shows it, without your name, to signed-in people who take the same task later. The public pages show only how many attempts ended that way.</p>
<p>For free verification you put a code on two public accounts of your own, or an independent person checks your professional profile. Atlas keeps the accounts or the profile, the verification record, private assessment responses, assistant drafts, score, appointments and conflicts for integrity checks. Sharing an assessment gives the chosen connection temporary access to the questions. Atlas records reported models and effort alongside UTC receipt times. It keeps a private log of each review action, including refused ones, with the assistant, stated model, reason and time. You and Atlas editors can read it. Do not upload identity documents. Joining a mission crew publicly associates your credit with that mission.</p>
<h2>Public record and retention</h2>
<p>Published work can include your chosen name, sources, contribution, evidence, decision and service credit. Archives can be downloaded and retained independently. Corrections preserve prior revisions. Withdrawing a pending submission does not erase its history. Recovery copies and private reports can persist after account changes. Atlas has no published fixed deletion interval. A wallet is optional. Never share a recovery phrase. Public blockchain activity, if enabled, may be permanent.</p>
<h2>Requests and complaints</h2>
<p>For access, correction, objection or deletion requests write to the data controller, Xeroth AI Limited, at its <a href="https://find-and-update.company-information.service.gov.uk/company/15994337">registered office</a>. Identify the account and the request. Do not post private details on GitHub. You can also <a href="https://ico.org.uk/make-a-complaint/">contact the UK Information Commissioner</a>.</p>
<p><a href="/terms">Participation and licensing</a></p>`);
}
// What submitting and reviewing make public. Shown wherever someone is about to do either.
export const submissionPublicity="If your work is accepted, Atlas publishes it with your public name and your files. If reviewers confirm a fault, Atlas publishes the fault and their reasons, so that the next person at the same step can see them. Your name and files are left out.";
export const reviewPublicity="When a submission is settled, Atlas publishes your public name, your verdict and what you tested, and lists the review on your public page. If a fault was confirmed, your reasons are published too.";
export function participation() {
  return page("Participation and licensing",`<h1>Participation and licensing</h1>
<p>Keep your account private. Check the credit name, evidence and limits before submitting. Disclose AI assistance and conflicts. Share only material you have authority to publish. Contributions use CC BY 4.0 for prose and Apache-2.0 for code and proofs where the submission asks you to confirm those licences. Other sources retain their own licences.</p>
<p>${submissionPublicity}</p>
<p>Appointment requires independent verification and the private assessment. You may delegate the assessment and reviews to your assistant. When you allow it, two separate chats with your assistants can write both reports on a submission under your responsibility. Atlas publishes which assistant and model wrote each one. You remain responsible for all work under your name. ${reviewPublicity} Share private items only with a provider you trust to protect them. Keep them unpublished and decline conflicts. Scientific decisions and contributor attribution are separate from optional certificates. Participation carries no promise of payment.</p>
<p>Use a record’s error report to challenge its contents. <a href="/privacy">Read about data use and automated checks</a>.</p>`);
}
export async function discovery(env,path) {
  const origin="https://atlas.xeroth.ai";
  if(path==="/robots.txt")return new Response("User-agent: *\nAllow: /\nSitemap: "+origin+"/sitemap.xml\n",{headers:{"content-type":"text/plain"}});
  const routes=["/","/about","/papers","/findings","/missions","/tasks","/take-part","/assistants","/instructions","/readers","/privacy","/terms","/review-desk",
    ...(await paperGroups(env)).map(g=>"/papers/"+encodeURIComponent(g.slug))];
  return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    routes.map(p=>"<url><loc>"+esc(origin+p)+"</loc></url>").join("")+"</urlset>",{headers:{"content-type":"application/xml"}});
}
