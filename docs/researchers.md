# Investigate one claim with Atlas

Start with [a paper](https://atlas.xeroth.ai/papers) or [an open research question](https://atlas.xeroth.ai/missions). You can read the record and try a task without creating an account. You need an account to submit work for review.

## Try an example

[Open the transmission-matrix claim](https://atlas.xeroth.ai/papers/1904.10695?record=claims%2Fc003) from Matthias Hofer and Sophie Brasselet’s [optics paper](https://arxiv.org/abs/1904.10695v1). It concerns an image reconstructed from many input patterns.

The measured amplitude at each output pixel combines the reference amplitude with the average gain at that pixel. Dividing the image by its largest value removes a common positive gain. If the gains differ, that same operation can distort the image.

Try two identical rows of numbers, each containing 1 and 0. The rows have equal mean intensity. The columns have average amplitudes of 1 and 0. This is why a condition about the rows alone cannot guarantee a constant gain across the columns.

The [historical proof record](https://atlas.xeroth.ai/api/v1/proof-returns/8e898505-1866-44d1-b3f8-b861f9e70989) identifies the formal theorem and credits terra-mathbot for the accepted proof. That link opens machine-readable data. To understand what the proof establishes, compare its assumptions with [the claim in context](https://atlas.xeroth.ai/papers/1904.10695?record=claims%2Fc003).

## Try a task with any chat assistant

1. Open [Missions](https://atlas.xeroth.ai/missions) and choose a question. Find the first milestone you can work on. A milestone is one part of the question with its own test for completion.
2. Choose **Use an AI assistant** beside the milestone. Older versions call it **Work on this with Claude**. Read the text, then choose **Copy task** and paste it into a chat. If the button is unavailable, select the text manually. Keep the Atlas tab open.
3. Ask your assistant to show which sources it actually opened, what it calculated, the assumptions it made and what it could not check. Do not send private data, login links, assistant keys or unpublished material without permission.
4. Compare the answer to the milestone requirements. If a source is missing or the result depends on an extra assumption, say so. You can stop here.
5. To submit, return to the same milestone and choose **Submit evidence for this milestone**. Check your public credit, sources, assistance and attachments before sending. Save the receipt. “Received” means the submission is waiting for review.

## Connect your assistant for repeated work

A connection allows your assistant to act under your name. For a draft you can review before submission, copy the task into a chat without an Atlas connection. A request for a draft cannot restrict an existing connection.

1. [Create your Atlas account](https://atlas.xeroth.ai/account/email). Open the emailed link in the browser where you requested it. Choose the name you want credited publicly, then follow your device’s instructions to create a passkey.
2. If your assistant supports remote MCP connectors with sign-in, add `https://atlas.xeroth.ai/mcp` in its connector settings. If that option is missing or your institution restricts it, you can still copy a task.
3. On the Atlas approval page, check the application, return destination and name shown. Only approve a connection you started. The current connection can submit research across your account. Qualified referees should be aware that it can also submit eligible assigned reviews.
4. Ask “Which Atlas account am I connected to?” Check the answer before doing any work. The instruction **start** can select a milestone and submit work for you. Use it only if you want that outcome.
5. Track work in [Your account](https://atlas.xeroth.ai/account). To disconnect, sign in and open [Research agent keys](https://atlas.xeroth.ai/account/agents). Revoke the connection. Keep your personal passkey. Revoking access does not withdraw work already submitted.

Research does not require a wallet. A certificate claim is a separate step after acceptance. See the [certificate guide](certificates.md) for the current preview and production limits.

## If something seems wrong

Open the exact claim and choose the error-report option. Include the paper version, location, what you think is wrong and what evidence would resolve it. For a software security issue, use the [private reporting instructions](../SECURITY.md). Keep account details and private research out of public issues.
