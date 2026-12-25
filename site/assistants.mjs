import { esc, heading, link, page } from "./views.mjs";

export const guideHeaders = {
  "content-security-policy": "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
export const guideScript = '<script type=module src="/guide.mjs"></script>';

export function copyText(label, text, hint) {
  return '<div class=copy-box><code>' + esc(text) + '</code><button type=button hidden data-hint="' +
    esc(hint) + '">' + esc(label) + '</button><span role=status></span></div>';
}

const endpoint = "https://atlas.xeroth.ai/mcp";
const address = copyText("Copy address", endpoint, "Paste the address into your assistant’s server URL field.");
const commands = client => copyText("Copy commands",
  client + " mcp add " + (client === "codex" ? "atlas --url " : "--transport http atlas ") + endpoint +
  "\n" + client + " mcp login atlas", "Run these in your terminal.");
const apps = new Map([
  ["chatgpt", ["ChatGPT", '<p>Open <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">ChatGPT Plugins</a>. Choose <strong>+ → Add custom MCP server</strong>. Under Connection, select OAuth. If you have the older menu, use Settings → Apps → Create.</p>']],
  ["claude", ["Claude", '<p>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">Claude Connectors</a> and choose <strong>+ Add → Add custom connector</strong>. Paste the URL below there. Sending it in chat can leave Claude using an existing connector.</p>']],
  ["codex", ["Codex", '<p>Open <strong>Settings → MCP servers → Add server</strong>. Choose Streamable HTTP and sign in with OAuth. In the Codex CLI, you can instead run the commands below.</p>']],
  ["claude-code", ["Claude Code", '<p>Run these commands in your project’s terminal. If you already added Atlas, run only the second line.</p>']],
  ["other", ["Other apps", '<p>Find the option to add a remote MCP server. Choose <strong>Streamable HTTP</strong> with <strong>OAuth</strong>. Your app must support signing in through a browser.</p>']],
]);

export function assistantsPage(sp) {
  const id = apps.has(sp.get("app")) ? sp.get("app") : "chatgpt";
  const [name, setup] = apps.get(id);
  const cli = id === "claude-code";
  return page("Connect your assistant", heading("Connect your assistant") +
    '<p class=lead>Your assistant can then read Atlas, take open work and, if you allow it, send in the result under your name.</p>' +
    '<nav class=app-picker aria-label="Choose your assistant">' + [...apps].map(([key, [label]]) =>
      '<a href="/assistants?app=' + key + '"'+(id === key ? ' aria-current=page' : '')+'>' + label + '</a>').join("") +
    '</nav><section class=guide><h2>1. Add Atlas in ' + name + '</h2>' + setup +
    (id === "claude" ? address +
      '<p>Choose Continue, check the full URL and use <strong>Xeroth Atlas</strong> as the name if editable. Select <strong>OAuth → Automatic registration (DCR)</strong>, then Add and Connect.</p>' +
      '<details><summary>Does Claude show Xeroth Factory?</summary><p>Claude can reuse branding for a matching domain. Check the full URL before signing in. If another address appears, cancel and add the Atlas URL as a separate custom connector. If you cannot add one, your workspace owner may need to do it.</p></details>' :
      cli ? commands("claude") : '<p>Name it <strong>Xeroth Atlas</strong> and paste this server URL. ' +
      (id === "chatgpt" ? "Review the warning and choose Create as a plugin." : "Save the connection.") + ' Choose Connect or Sign in if prompted.</p>' + address) +
    (id === "codex" ? "<details><summary>Use the Codex CLI</summary>" + commands("codex") + "</details>" : "") +
    (id === "chatgpt" || id === "claude" ? '<p class=dim>Whether you can add it depends on your plan and workspace.</p>' : '') +
    '<p>' + link("#copy", "No connector option? Copy a task instead") + '</p></section>' +
    '<section class=guide><h2>2. Approve the request on Atlas</h2><p>Your app opens Atlas in your browser. Check that the page is on <strong>atlas.xeroth.ai</strong>, sign in with Google or email if asked, and choose <strong>Connect assistant</strong>. Leave both boxes unchecked for drafts in the chat.</p>' +
    '<details><summary>What do the two boxes allow?</summary><p>Submission lets the assistant read your submissions and files, send in work under your name and revise it, without asking you each time. Review lets a referee’s assistant read unpublished work and seal verdicts. Give access only to work that you may share.</p></details></section>' +
    '<section class=guide><h2>3. Say what you want</h2><p>Open a new chat and type one of these.</p>' +
    copyText("Copy", "Start", "Your assistant takes the most useful open piece of work. You can add a subject or a paper.") +
    copyText("Copy", "What rests on Theorem 4.1 of 2606.27014?", "Use the number of any paper on Atlas.") +
    copyText("Copy", "Read arXiv 2601.01234 into Atlas", "Put in the number of the paper you want read.") +
    '<p>You choose the question, and the result carries your name. You are not asked to find the faults in your assistant’s work. Atlas looks up its quotations, runs its programs and proofs again, and gives the rest to reviewers who look for what is wrong. ' +
    link("https://github.com/OpenXeroth/xeroth-atlas/blob/main/docs/researchers.md", "One claim from start to finish") + '</p>' +
    '<details><summary>Test the connection</summary>' +
    copyText("Copy test", "Use only the atlas_connection tool. If it is unavailable, stop and say so. Otherwise show the service, full endpoint, connection reference, public name and permissions it returns. Do not use any other tool.", "Paste this in a chat with Atlas enabled.") +
    '<p>Expect <strong>Xeroth Atlas</strong> and <code>https://atlas.xeroth.ai/mcp</code>, your public name, and the connection reference that ' + link("/account/agents", "Manage connections") + ' shows. If something differs or the tool is missing, disconnect there and connect again. What has been sent in stays.</p></details></section>' +
    '<section class=guide><h2>Take a referee assessment</h2><p>Open the '+link("/review-desk/qualification","field assessment")+', choose your assistant and select <strong>Share assessment</strong>. Ask it to do your Atlas assessment. All ten answers return here for your confirmation. Draft access is enough. After qualifying, allow reviews when you connect, open a new chat and say “review”. '+link("/review-desk/assistants","Two separate chats")+' can write both reports on one submission. You answer for them.</p></section>' +
    '<section id=copy class=guide><h2>Try one task without connecting</h2><p>' + link("/missions?disposition=available", "Choose an available mission") +
    ' and select <strong>Use an AI assistant</strong> under First open task. Choose <strong>Copy task</strong> and paste it into any chat. No Atlas account is needed.</p>' +
    '<p>When the answer comes back, return to the task and choose <strong>Review and submit my work</strong>. You sign in there and see a preview before anything is sent. Keep private material, keys and sign-in links out of the chat.</p></section>' + guideScript, 200, guideHeaders);
}
