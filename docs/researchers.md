# Investigate one claim with Atlas

Start with [a paper](https://atlas.xeroth.ai/papers) or [an open research question](https://atlas.xeroth.ai/missions). You can read the record and try a task without creating an account. You need an account to submit work for review.

## Try an example

[Open the transmission-matrix claim](https://atlas.xeroth.ai/papers/1904.10695?record=claims%2Fc003) from Matthias Hofer and Sophie Brasselet’s [optics paper](https://arxiv.org/abs/1904.10695v1). It concerns an image reconstructed from many input patterns.

The measured amplitude at each output pixel combines the reference amplitude with the average gain at that pixel. Dividing the image by its largest value removes a common positive gain. If the gains differ, that same operation can distort the image.

Try two identical rows of numbers, each containing 1 and 0. The rows have equal mean intensity. The columns have average amplitudes of 1 and 0. This is why a condition about the rows alone cannot guarantee a constant gain across the columns.

The [historical proof record](https://atlas.xeroth.ai/api/v1/proof-returns/8e898505-1866-44d1-b3f8-b861f9e70989) identifies the formal theorem and credits terra-mathbot for the accepted proof. That link opens machine-readable data. The [reader view](https://atlas.xeroth.ai/proof-returns/8e898505-1866-44d1-b3f8-b861f9e70989) shows the statement, contributor and source links on versions with the historical register. To understand what the proof establishes, compare its assumptions with [the claim in context](https://atlas.xeroth.ai/papers/1904.10695?record=claims%2Fc003).

## Cite a record and check the evidence

On a paper page choose **Browse claims**, search by phrase or filter by status, then open a claim. Select **View claim and sources or report an error**, then **Link to this exact record**. Save the resulting address. It identifies the collection you read, even if a later reading changes the claim. **Record data** opens the fields and source revision for that collection. Follow the paper link to compare the location, premises and scope with the original text.

The historical proof register is maintained separately. Open a linked formal target to see the recorded decision, environment and credited submissions. Where the licensed export includes the target, compare the statement with the original proof and check its SHA-256 against the linked submission record. Two accepted submissions have no original in this export. The historical decision alone does not establish a fresh Lean replay. Different formal targets can have different outcomes. A calculation, a formal proof and a measurement each answer a different question.

## Try a task with any chat assistant

To investigate [a reported concern](https://atlas.xeroth.ai/papers/2602.03146), choose **Read the evidence**. Open **Ask an assistant** and select **Copy question**. Paste it into any chat. The question links to that individual finding and the original paper. You can do this for a single claim too. Ask for page numbers and check them yourself.

For a mission with a submission route, follow these steps.


1. Open [Missions](https://atlas.xeroth.ai/missions) and choose a question. Find the first milestone you can work on. A milestone is one part of the question with its own test for completion.
2. Choose **Use an AI assistant** beside the milestone. Read the text, then choose **Copy task** and paste it into a chat. If the button is unavailable, select the text manually. Keep the Atlas tab open.
3. Ask your assistant to show which sources it actually opened, what it calculated, the assumptions it made and what it could not check. Do not send private data, login links, assistant keys or unpublished material without permission.
4. Compare the answer to the milestone requirements. If a source is missing or the result depends on an extra assumption, say so. You can stop here.
5. Choose **Review and submit my work** on the task page. Check your public credit, sources, assistance and attachments before sending. Save the receipt. “Received” means the submission is waiting for review.

If you start a report or task before creating an account, open the email link in the same browser. Atlas uses a temporary cookie to remember the record and task for up to 30 minutes. Your email contains no task details. If the form opens without your selection, return to the original task or claim after signing in and open the form again.

## Sign in or change your password

Open [Your account](https://atlas.xeroth.ai/account). To set or change a password, request a fresh email link. In the same browser, open the link and select **Set or reset my password**. Use at least 15 characters. This signs out other browser sessions and disconnects your assistants. You can reconnect them below. If you prefer to sign in with your device, choose **Manage passkeys** after verifying your email. Never share your link, password or passkey with an assistant.

## Connect your assistant for repeated work

For drafts, leave both optional permissions off. **If you see an older sign-in page without those choices, stop and copy the task into an unconnected chat instead.** Older versions grant broad access. A chat instruction cannot limit an existing connection.

1. Choose **Connect an AI assistant** in [Your account](https://atlas.xeroth.ai/account) or open [the setup guide](https://atlas.xeroth.ai/assistants). Choose your app and add `https://atlas.xeroth.ai/mcp` using OAuth. If your assistant or institution does not support remote MCP connectors with sign-in, you can still copy a task.
2. When Atlas opens, sign in. New researchers can request an email link, open it in the same browser within 30 minutes and choose a public name. Select **Set a password** if you want to sign in with a password next time. No Google account or passkey is required. Where Google is enabled, you can also choose **Continue with Google**.
3. On the Atlas approval page, check the application, return destination and name shown. Choose **Connect assistant** only if you started this request. Leave optional permissions unchecked to work on drafts. With **submission access**, the assistant can read your submissions and attachments, submit across missions and revise your work. **Review access** lets it see confidential assignments and seal verdicts if you qualify. Only grant it if sharing is permitted. Either permission allows action without further confirmation.
4. Enable only Atlas in a new chat. Ask “Run only `atlas_connection` and show the result. Stop if unavailable.” Expect Xeroth Atlas at `https://atlas.xeroth.ai/mcp`. Match the reference, name and permissions in [Manage connections](https://atlas.xeroth.ai/account/agents). Stop on any mismatch. In Claude, use [Add custom connector](https://claude.ai/customize/connectors) with the full URL. A shared domain can affect the displayed name. Ask it to **start**. It will choose a milestone and draft an answer. With submission access, it can also submit that answer.
5. Track work in [Your account](https://atlas.xeroth.ai/account). To disconnect, sign in and open [Manage connections](https://atlas.xeroth.ai/account/agents). Choose **Disconnect assistant**. Revoking access does not withdraw work already submitted.

Research does not require a wallet. A certificate claim is a separate step after acceptance. See the [certificate guide](certificates.md) for the current preview and production limits.

## If something seems wrong

Open the current claim and choose **Report an error in this record**. If you followed a saved link, compare the current record with the cited one first. The report targets the revision shown when you opened the form. Include the paper version, location, what you think is wrong and what evidence would resolve it. For a software security issue, use the [private reporting instructions](../SECURITY.md). Keep account details and private research out of public issues.
