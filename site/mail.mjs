// Every email Atlas sends goes through sendMail, from the Email Service sending domain, and is recorded in admin_mail as it is sent.
import {sql} from "./record.mjs";

const mailLog = "CREATE TABLE IF NOT EXISTS admin_mail(id INTEGER PRIMARY KEY, sent_at TEXT NOT NULL, sender TEXT, recipient TEXT, subject TEXT, body TEXT)";

export async function logMail(env, sender, recipient, subject, body, extra = {}) {
  await sql(env, mailLog).run();
  for (const [col, type] of [["message_id", "TEXT"], ["thread", "TEXT"], ["error", "TEXT"]])
    try { await env.DB.prepare("ALTER TABLE admin_mail ADD COLUMN " + col + " " + type).bind().run(); } catch { /* the column exists */ }
  await sql(env, "INSERT INTO admin_mail(sent_at,sender,recipient,subject,body,message_id,thread,error) VALUES(?,?,?,?,?,?,?,?)",
    new Date().toISOString(), sender, recipient, subject, body, extra.message_id ?? null, extra.thread ?? null, extra.error ?? null).run();
}

// to is one address or a list. A failed send is recorded with its error and the error is raised.
export async function sendMail(env, {to, subject, text, replyTo, headers, thread, signIn = false}) {
  const from = env.CERTIFICATE_EMAIL_FROM;
  if (!env.CLAIM_EMAIL || !from) throw Error("Email sending is not configured");
  const list = [to].flat();
  let id;
  try {
    const result = await env.CLAIM_EMAIL.send({
      from: {email: from, name: "Atlas"}, to: list, subject, text,
      ...(replyTo ? {replyTo} : {}), ...(headers ? {headers} : {}),
    });
    id = result?.messageId ?? null;
  } catch (e) {
    // Providers can echo a full one-time link in a failure or message identifier.
    if (signIn) {
      await logMail(env, from, "[private]", "Account sign-in", "", {error: "Delivery failed"});
      throw Error("Sign-in email delivery failed");
    }
    await logMail(env, from, list.join(", "), subject, text, {thread, error: (e.code ? e.code + ": " : "") + e.message});
    throw e;
  }
  if (signIn) await logMail(env, from, "[private]", "Account sign-in", "");
  else await logMail(env, from, list.join(", "), subject, text, {message_id: id, thread});
  return id;
}
