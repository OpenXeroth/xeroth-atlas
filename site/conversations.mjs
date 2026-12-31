// A number for each chat. One connection serves every chat a person opens, so without it Atlas could not tell two
// readings of the same work from one reading sent twice, or a reviewer from the chat that wrote the work.
import {demand,Failure,first,sha,sql} from "./record.mjs";

export const conversationSchema=[
  `CREATE TABLE IF NOT EXISTS conversations(
    id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES desk_accounts(id), connection TEXT NOT NULL,
    transport TEXT, started TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS conversation_work(
    conversation TEXT NOT NULL REFERENCES conversations(id), draft TEXT NOT NULL, PRIMARY KEY(conversation,draft))`];
export const conversationIndex="CREATE UNIQUE INDEX IF NOT EXISTS conversation_transport ON conversations(connection,transport) WHERE transport IS NOT NULL";
export const conversationHelp="This chat's number, from start, get_task, get_submission, contribute or review.";

const letters="0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const number=()=>"C-"+[...crypto.getRandomValues(new Uint8Array(8))].map(b=>letters[b%32]).join("");
async function prepare(env){
  await env.DB.batch(conversationSchema.map(q=>sql(env,q)));
  await sql(env,conversationIndex).run();
}

// Some apps keep one session with Atlas for a whole chat. The session is then proof enough of which chat is asking.
const bound=(env,a)=>a.transport ? first(env,"SELECT id FROM conversations WHERE connection=? AND transport=?",a.agentKey,a.transport) : null;

export async function startConversation(env,a){
  await prepare(env);
  const id=number();
  await sql(env,"INSERT OR IGNORE INTO conversations VALUES(?,?,?,?,?)",id,a.id,a.agentKey,a.transport||null,new Date().toISOString()).run();
  return (await bound(env,a))?.id || id;
}

// Who is asking. known says that this is not a chat Atlas is meeting for the first time in this very request, and given that it
// stated its number itself.
export async function whichConversation(env,a,given){
  if(!a?.agentKey)return null;
  if(given){
    await prepare(env);
    const row=await first(env,"SELECT id FROM conversations WHERE id=? AND account=?",String(given).trim().toUpperCase(),a.id);
    demand(row,"conversation_unknown","conversation",null,422);
    return {id:row.id,known:true,given:true};
  }
  if(!a.transport)return null;
  await prepare(env);
  const before=await bound(env,a);
  return before ? {id:before.id,known:true} : null;
}

// A review needs a number. An app that keeps a session gets one without asking.
export async function reviewer(env,a){
  if(a.chat)return a.chat;
  demand(a.transport,"conversation_required","conversation",null,422);
  a.chat={id:await startConversation(env,a),known:false};
  return a.chat;
}

export const yourNumber=id=>"This chat's number is "+id+". Send it as conversation with every call to Atlas. If this chat already had a number, keep the earlier one.";
// Who holds a task for the moment: one chat of one account.
export const holder=a=>sha("suggestion:"+a.id+(a.chat?.id?":"+a.chat.id:""));
// The number comes with the task, because the work has to be sent with it.
export async function numberForWork(env,a){
  if(!a?.agentKey)return "";
  a.chat||={id:await startConversation(env,a),known:false};
  return yourNumber(a.chat.id);
}
// Atlas keeps work with the chat that sent it, because no chat reviews its own work. An app that opens a new session
// for every call looks like a new chat each time, so it has to send the number.
export async function author(env,a){
  if(!a?.agentKey || a.chat?.known)return;
  throw new Failure(422,"conversation_required",{code:"conversation_required",field:"conversation",limit:null,
    explanation:"Atlas keeps work with the chat that sent it, so that no chat reviews its own work. If Atlas already gave this chat a number, send that one as conversation. If not, this chat's number is "+
      (a.chat?.id || await startConversation(env,a))+". Nothing was stored. Send the same call again with the number. If your Atlas tools have no conversation field, reconnect to Atlas first."});
}

export async function recordWork(env,a,draft){
  const chat=a.chat || (a.transport ? {id:await startConversation(env,a)} : null);
  if(!chat || !draft)return;
  await prepare(env);
  await sql(env,"INSERT OR IGNORE INTO conversation_work SELECT ?,id FROM drafts WHERE id=?",chat.id,draft).run();
}

// A reviewer comes to the work with no stake in it. A chat that has worked on the mission, or that reported on an
// earlier version, does not review this one. That holds for a published result that is reviewed again, and for an earlier offer of it
// that ended without a decision. When only quoted sentences have changed, the chats that reported on the version before may check the change. A chat that has read one answer to a task does not judge another. No chat reads a piece of work and a copy of it with a planted fault.
export const workedOn=(chat,draft)=>`EXISTS(WITH me(id) AS (SELECT ${chat}) SELECT 1 FROM me WHERE
  EXISTS(SELECT 1 FROM conversation_work w JOIN drafts x ON x.id=w.draft WHERE w.conversation=me.id
    AND (x.id=${draft}.id OR json_extract(x.proposal,'$.target.id')=json_extract(${draft}.proposal,'$.target.id')))
  OR EXISTS(SELECT 1 FROM seat_conversations h WHERE h.draft=${draft}.id AND h.revision<>${draft}.nonce AND h.conversation=me.id
    AND h.revision IS NOT json_extract(${draft}.proposal,'$.text_correction.previous'))
  OR EXISTS(SELECT 1 FROM seat_conversations h JOIN drafts x ON x.id=h.draft WHERE h.conversation=me.id AND x.id<>${draft}.id AND (json_extract(x.proposal,'$.job.id')=json_extract(${draft}.proposal,'$.job.id')
    OR json_extract(x.proposal,'$.republishes.id')=json_extract(${draft}.proposal,'$.republishes.id')))
  OR EXISTS(SELECT 1 FROM seat_conversations h JOIN drafts x ON x.id=h.draft JOIN publications u ON u.id=x.publication JOIN revisions v ON v.seq=u.seq
    WHERE h.conversation=me.id AND v.id=json_extract(${draft}.proposal,'$.republishes.id'))
  OR EXISTS(SELECT 1 FROM seat_conversations h JOIN planted_faults p ON (p.draft=h.draft AND p.source=${draft}.id) OR (p.source=h.draft AND p.draft=${draft}.id) WHERE h.conversation=me.id))`;
// For a result whose earlier report was set aside: other chats were promised, in a pair, an ordinary seat and a ruling. Where a chat of
// the same account is kept out, one that does not state its number could be that chat. An app's session is no proof, since it can be new.
export async function otherChat(env,a,id,chat){
  demand(!await first(env,`SELECT 1 FROM drafts d WHERE d.id=? AND ${workedOn("?","d")}`,id,chat.id),"new_chat_needed","conversation",null,409);
  if(chat.given || !await first(env,`SELECT 1 FROM conversations c JOIN drafts d ON d.id=? WHERE c.account=? AND ${workedOn("c.id","d")}
    AND c.id IN (SELECT conversation FROM seat_conversations UNION SELECT conversation FROM conversation_work)`,id,a.id))return;
  throw new Failure(409,"conversation_required",{code:"conversation_required",field:"conversation",limit:null,
    explanation:"Another chat of this account reported on this result or worked on its mission, and may not review it. If Atlas already gave this chat a number, send that one as conversation. If not, this chat's number is "+
      chat.id+". Nothing was stored. Send the same call again with the number. If your Atlas tools have no conversation field, reconnect to Atlas first."});
}
