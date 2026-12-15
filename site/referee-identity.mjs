import { first, insist, sql } from "./record.mjs";
import { heading, link, page } from "./views.mjs";

const route = "/review-desk/identity";
export const refereeReturnPath = route + "/return";
const pageHeaders = {
  "cache-control": "private,no-store",
  "referrer-policy": "same-origin",
  "content-security-policy": "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self' https://checkout.stripe.com https://verify.stripe.com; base-uri 'none'; frame-ancestors 'none'",
};

export function refereeReturn() {
  return page("Return to Atlas", heading("Return to Atlas") +
    '<p>Continue to your referee desk to check your payment or identity verification.</p>' +
    '<form method="post" action="' + route + '"><button>Continue to referee desk</button></form>', 200, pageHeaders);
}

export const identitySchema = `CREATE TABLE IF NOT EXISTS referee_identity(
  account TEXT NOT NULL REFERENCES desk_accounts(id), mode TEXT NOT NULL, attempt TEXT NOT NULL UNIQUE,
  checkout TEXT UNIQUE, session TEXT UNIQUE, verified_at TEXT, PRIMARY KEY(account,mode))`;

function go(url, host) {
  const next = new URL(url);
  insist(next.protocol === "https:" && next.host === host && !next.username && !next.password,
    "Stripe returned an unexpected destination", 502);
  return new Response(null, {status:303, headers:{location:next.href,"cache-control":"private,no-store","referrer-policy":"no-referrer"}});
}

export async function refereeIdentity(req, env, account, request = fetch) {
  insist(account && account.role !== "mission_reader", "Sign in to your Atlas contribution account", 401);
  const mode = env.STRIPE_IDENTITY_MODE;
  const configured = ["test","live"].includes(mode) && env.STRIPE_IDENTITY_KEY && /^price_[A-Za-z0-9]+$/.test(env.STRIPE_REFEREE_PRICE);
  const view = (message, submit = "") => page("Referee identity", heading("Referee identity") +
    "<p>" + message + "</p>" + (submit ? '<form method="post" action="'+route+'"><button>'+submit+"</button></form>" : "") +
    "<p>" + link("/review-desk","Review desk") + "</p>",200,pageHeaders);
  if (!configured) {
    insist(req.method === "GET","Referee identity verification is not open",503);
    return view("Referee identity verification has not opened.");
  }
  const returnUrl = new URL(route, env.NATIVE_ORIGIN);
  const fromStripe = new URL(refereeReturnPath, returnUrl).href;
  insist(returnUrl.protocol === "https:", "Invalid referee return origin", 503);
  await sql(env,identitySchema).run();
  const load = () => first(env,"SELECT * FROM referee_identity WHERE account=? AND mode=?",account.id,mode);
  let row = await load();
  if (req.method === "GET") {
    if (row?.verified_at) return view((mode === "live" ?
      "Stripe verified your identity. Qualify in a field to become a referee." :
      "Your test-mode verification is complete.") + " " + link("/review-desk/qualification","Qualify as a referee"));
    return view("Referees pay the verification fee shown at Stripe Checkout. Stripe then checks your document and matching selfie. Atlas retains the verification reference and outcome. Return here to check progress.", row ? "Continue verification" : "Start verification");
  }
  insist(req.method === "POST","Use POST",405);
  insist(req.headers.get("origin") === returnUrl.origin, "Unrecognised form origin",403);
  if (row?.verified_at) return go(returnUrl.href,returnUrl.host);
  if (!row) {
    await sql(env,"INSERT OR IGNORE INTO referee_identity(account,mode,attempt) VALUES(?,?,?)",account.id,mode,crypto.randomUUID()).run();
    row = await load();
  }
  const call = async (path, fields, operation) => {
    const headers = {Authorization:"Bearer "+env.STRIPE_IDENTITY_KEY};
    if (fields) headers["Idempotency-Key"]="atlas-referee-"+row.attempt+"-"+operation;
    const response = await request("https://api.stripe.com/v1/"+path,{
      method:fields?"POST":"GET", headers, body:fields ? new URLSearchParams(fields) : undefined, redirect:"manual",
    });
    let refusal = "";
    if (!response.ok) {
      // Record why Stripe refused. Only its error fields are logged, never the key or what we sent.
      const failure = (await response.json().catch(() => null))?.error ?? {};
      console.error("Stripe refused "+(fields ? "POST " : "GET ")+path.split("/").slice(0,2).join("/")+": HTTP "+response.status+
        " type="+failure.type+" code="+failure.code+" message="+failure.message);
      // Stripe's own short error code tells the referee and the operator what to report.
      if (/^[a-z_]{1,64}$/.test(failure.code || "")) refusal = " Stripe's reason: " + failure.code + ".";
    }
    insist(response.ok,"Stripe could not complete this step."+refusal+" You can retry.",502);
    const result = await response.json();
    insist(result.livemode === (mode === "live") && result.client_reference_id === account.id &&
      result.metadata?.atlas_attempt === row.attempt,"Unexpected verification session",502);
    return result;
  };
  const bind = async (column, id) => {
    const saved = await sql(env,`UPDATE referee_identity SET ${column}=? WHERE account=? AND mode=? AND attempt=? AND (${column} IS NULL OR ${column}=?)`,
      id,account.id,mode,row.attempt,id).run();
    insist(saved.meta.changes,"Verification changed. Reopen the referee desk.",409);
  };
  if (!row.session) {
    const common = {client_reference_id:account.id,"metadata[atlas_attempt]":row.attempt};
    const payment = row.checkout ? await call("checkout/sessions/"+row.checkout) :
      await call("checkout/sessions",{...common,mode:"payment","line_items[0][price]":env.STRIPE_REFEREE_PRICE,
        "line_items[0][quantity]":"1",success_url:fromStripe,cancel_url:fromStripe},"checkout");
    insist(payment.object === "checkout.session" && /^cs_[A-Za-z0-9_]+$/.test(payment.id) && payment.mode === "payment","Invalid fee session",502);
    if (!row.checkout) await bind("checkout",payment.id);
    if (payment.status === "expired") {
      await sql(env,"DELETE FROM referee_identity WHERE account=? AND mode=? AND attempt=? AND session IS NULL AND checkout=?",account.id,mode,row.attempt,payment.id).run();
      return view("The checkout expired. Start a new verification.", "Start verification");
    }
    if (payment.status !== "complete" || payment.payment_status !== "paid") {
      if (payment.status === "open" && payment.url) return go(payment.url,"checkout.stripe.com");
      return view("Stripe is confirming the verification fee.", "Check payment");
    }
    const session = await call("identity/verification_sessions",{...common,type:"document",
      "options[document][require_matching_selfie]":"true",return_url:fromStripe},"identity");
    insist(session.object === "identity.verification_session" && /^vs_[A-Za-z0-9]+$/.test(session.id), "Invalid identity session",502);
    await bind("session",session.id);
    row = await load();
  }
  const session = await call("identity/verification_sessions/"+row.session);
  insist(session.object === "identity.verification_session" && session.id === row.session && session.type === "document" &&
    session.options?.document?.require_matching_selfie === true && !session.redaction,"Unexpected identity result",502);
  if (session.status === "verified") {
    await sql(env,"UPDATE referee_identity SET verified_at=COALESCE(verified_at,?) WHERE account=? AND mode=? AND session=?",
      new Date().toISOString(),account.id,mode,row.session).run();
    return go(returnUrl.href,returnUrl.host);
  }
  if (session.status === "requires_input" && session.url) return go(session.url,"verify.stripe.com");
  if (session.status === "canceled") return view("Stripe canceled this verification. Contact the Atlas operator with your Atlas account ID before paying again.");
  insist(session.status === "processing","Unknown identity verification state",502);
  return view("Stripe is processing your verification.", "Check verification");
}
