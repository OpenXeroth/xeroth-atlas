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
    '<p class=lead>Choose your app to let it read public research and draft an answer in chat. You decide what to submit.</p>' +
    '<nav class=app-picker aria-label="Choose your assistant">' + [...apps].map(([key, [label]]) =>
      '<a href="/assistants?app=' + key + '"'+(id === key ? ' aria-current=page' : '')+'>' + label + '</a>').join("") +
    '</nav><section class=guide><h2>1. Add Atlas in ' + name + '</h2>' + setup +
    (id === "claude" ? address +
      '<p>Choose Continue, check the full URL and use <strong>Xeroth Atlas</strong> as the name if editable. Select <strong>OAuth → Automatic registration (DCR)</strong>, then Add and Connect.</p>' +
      '<details><summary>Does Claude show Xeroth Factory?</summary><p>Claude can reuse branding for a matching domain. Check the full URL before signing in. If another address appears, cancel and add the Atlas URL as a separate custom connector. If you cannot add one, your workspace owner may need to do it.</p>' +
      '<p>In a new chat, enable only the connector you just added. Look for <code>atlas_connection</code> and run the test below. If it is missing, stop. Keep research and account details out of that chat.</p></details>' :
      cli ? commands("claude") : '<p>Name it <strong>Xeroth Atlas</strong> and paste this server URL. ' +
      (id === "chatgpt" ? "Review the warning and choose Create as a plugin." : "Save the connection.") + ' Choose Connect or Sign in if prompted.</p>' + address) +
    (id === "codex" ? "<details><summary>Use the Codex CLI</summary>" + commands("codex") + "</details>" : "") +
    (id === "chatgpt" || id === "claude" ? '<p class=dim>Availability depends on your plan and workspace. Atlas has not verified the full connection in this hosted app.</p>' : '') +
    '<p>' + link("#copy", "No connector option? Copy a task instead") + '</p></section>' +
    '<section class=guide><h2>2. Approve the request on Atlas</h2><p>Your app opens Atlas in your browser. Sign in with Google or email if asked. Check that the sign-in page is on <strong>atlas.xeroth.ai</strong>. Check the app, return address and your public name. Leave both boxes unchecked for drafts and choose <strong>Connect assistant</strong>.</p>' +
    '<details><summary>What do the optional permissions allow?</summary><p>Submission access lets the app read your submissions and attachments, submit across missions and revise work. Review access lets eligible reviewers share confidential assignments and seal verdicts. Either allows actions without another confirmation. Only grant access you are allowed to share.</p></details></section>' +
    '<section class=guide><h2>3. Test it in a new chat</h2><p>Enable only Xeroth Atlas for this test. Paste this request.</p>' +
    copyText("Copy test", "Use only the atlas_connection tool. If it is unavailable, stop and say so. Otherwise show the service, full endpoint, connection reference, public name and permissions it returns. Do not use any other tool.", "Paste this in a chat with Atlas enabled.") +
    '<p>Expect <strong>Xeroth Atlas</strong> and <code>https://atlas.xeroth.ai/mcp</code>. For drafts, submission and review should both be false. If anything differs, stop.</p>' +
    '<p>Match the connection reference and your name in ' + link("/account/agents", "Manage connections") + '. If they differ or the tool fails, ' + link("/account/agents", "review or disconnect assistants") + ' and reconnect with the right account. Disconnecting stops future access. Previous submissions remain on file.</p>' +
    '<p>Once verified, <code>atlas_connection</code> checks your name and permissions and <code>next_milestone</code> suggests a research task.</p></section>' +
    '<section class=guide><h2>Take a referee assessment</h2><p>Open the '+link("/review-desk/qualification","field assessment")+', choose your assistant and select <strong>Share assessment</strong>. Ask it to do your Atlas assessment. All ten answers return here for your confirmation. Draft access is enough. After qualifying, allow confidential reviews when you connect, then open a new chat and ask it to review for Atlas. Any connected assistant can do this. '+link("/review-desk/assistants","Two separate chats")+' can write both reports on one submission. You are responsible for the work.</p></section>' +
    '<section id=copy class=guide><h2>Try one task without connecting</h2><p>' + link("/missions?disposition=available", "Choose an available mission") +
    ' and select <strong>Use an AI assistant</strong> under First open task. Choose <strong>Copy task</strong> or select the text under Task to share. Paste it into any chat. No Atlas account is needed.</p>' +
    '<p>Check the sources and reasoning yourself. Return to the task and choose <strong>Review and submit my work</strong> to sign in and check the preview and credit. Keep private material, keys and sign-in links out of chat.</p></section>' + guideScript, 200, guideHeaders);
}
