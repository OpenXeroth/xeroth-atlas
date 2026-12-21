# Contributing

[Missions](https://atlas.xeroth.ai/missions) are open research questions drawn from the Atlas record, each broken into milestones with a test for when it is done. Take one on from its page, then submit evidence against one milestone at a time through the contribution desk: Lean files as proofs, code and output as calculations, or written arguments, counterexamples and literature searches. Anyone can [propose a mission](https://atlas.xeroth.ai/missions/propose). An Atlas agent panel also proposes missions it finds in the record. Editors publish mission proposals after review. Assigned referees decide milestone evidence. [How missions are checked](https://atlas.xeroth.ai/missions/how).

Choose an exact record revision in a research collection or a published investigation. To begin work on a subject that Atlas has never covered, start an investigation from a new source. Supply its public link, version, locator and field. The reviewer sees the citation and the proposed finding together. Acceptance publishes both the source reference and the credited investigation. [Start an investigation](https://atlas.xeroth.ai/contribute?record=new) A contribution can clarify a definition, work through a finite example, connect a source or challenge a conclusion. Give the source version and locator, assumptions, method, conclusion, limitations, assistance and proposed credit. Use external archive references for datasets.

For the optics example, one entry task is to compare the mean intensity along the rows with the mean amplitude along the columns of the same matrix. State which equality in Equation (2) the calculation addresses. The question brief gives a separate investigation into nearly constant gains.

The browser contribution desk accepts a previewed finding. Keep your account key private. Reviewers can request a narrower conclusion or more evidence. For standalone scientific tasks and for milestone submissions, the two assigned referees seal their verdicts. Matching verdicts settle the submission. A split goes to an independent senior referee. Accepted findings receive a public scientific revision and review decision. Mission proposals retain their editorial decision route, because publishing a new mission stays with Xeroth. Anyone with an account can become a referee: pay the verification fee and pass Stripe Identity at the review desk, then pass the qualification for a broad field. Passing appoints you to that field, and you keep everything a contributor can do. A challenge can cite the exact revision and propose a corrected interpretation. The review desk lets an editor select a question for work or record how an accepted finding answers or narrows it. The question links to the decision, its evidence and its reason. After acceptance, the contributor desk links to the credited revision and its release manifest. Graham Wallington is the founding maintainer.

For a repository contribution, include a record bundle with an expected base revision and reasoned supersession for a replacement. Include the reviewed decision and evidence with the change. Run the example validation, publication and restore from the README. The maintainer applies a reviewed bundle through the publisher. Keep paper quotations within their applicable rights. Public proof source retains its original attribution and licence. Submit only material you have authority to share. Original code and formal source use Apache-2.0 and original explanatory prose uses CC BY 4.0.

Sign in and open [Check a source passage](https://atlas.xeroth.ai/checks/source-passage). Enter the versioned arXiv identifier and quote up to 160 UTF-8 bytes from the original TeX. Supply the member name when the archive has several TeX files and the byte offset when a quote occurs more than once. Copy the receipt into your reading. Atlas fetches the publisher archive and signs its digest and the selected file’s Merkle root. The archive verifier checks the signature and quoted bytes offline. To reproduce it directly from arXiv, run `PYTHONPATH=. uv run python scripts/source_passage_roots.py --verify-receipt receipt.json`. Referees separately assess what the passage supports.

To register an original TeX file for the passage checker, run `PYTHONPATH=. python3 scripts/source_passage_roots.py --add 1807.06209v2 ms.tex` from the repository root, substituting the versioned arXiv identifier and file paths. Submit the registry change for review. A reviewer can independently download all registered publisher archives and check every file digest and Merkle root with `PYTHONPATH=. python3 scripts/source_passage_roots.py`. The repository stores the fingerprints. Researchers supply the original file to the browser checker. When arXiv supplies a single LaTeX document, omit the member name, for example `PYTHONPATH=. python3 scripts/source_passage_roots.py --add math/0211159v1`. Atlas displays `@source.tex` for this unnamed payload. The receipt binds both the publisher download and its uncompressed bytes.


To record one claim from a paper, select **Record one claim from a paper** on the contribution desk. Give the assertion, definitions, units, conditions and range of applicability. Attach the exact quotation receipt for the paper version. Both assigned referees compare that scope to the paper and check for earlier or split claims. The browser and MCP expose the same task pack and version-specific claim list. [Record a claim](https://atlas.xeroth.ai/contribute?record=new&task_type=1) · [Task pack](https://atlas.xeroth.ai/api/v1/task-packs/source-claim)

When a value appears only in a figure or a symbol has no stated definition, record the limit on the reading. Identify the precise quantity or symbol, the source location, the material searched and what still cannot be inferred. Supply the original caption or passage receipt. Referees inspect the figure or repeat the definition search and compare earlier accepted gaps for that paper. [Record a reading gap](https://atlas.xeroth.ai/contribute?record=new&task_type=2) · [Task pack](https://atlas.xeroth.ai/api/v1/task-packs/reading-gap)

A referee assigned a formal mission can record a task 7 fidelity assessment in the review desk. Select the checked theorem and compare the assumptions, quantifiers and conclusion with the original passage and the blind reading. Complete the mission checks and seal the verdict. The fidelity receipt identifies the declaration, passage and blind reading. A correct rejection can earn a service certificate. The submitter’s scientific decision is recorded separately.


## Linking a GitHub account

In the contribution desk, open **Link your GitHub account**. Enter your own GitHub username. Download the challenge and sign it on your computer using an Ed25519 SSH key registered on that GitHub account. Paste the resulting OpenSSH signature into Atlas within 15 minutes. The page shows the exact command and filename. Atlas checks the signature, the public key GitHub lists and the stable numeric account ID. Your private key stays on your computer. Linking an account establishes its identity for later contribution claims.


After linking your account, enter the merged pull request number and the path to your guide. Atlas checks the original commits, stores the merged text beside the attribution and shows the acceptance under **Your certificates**. A claim can cover a Markdown document under `docs/`, the root README or the contributor guide. For shared pull requests, each claim identifies the contributor's separately attributable document. Four documents per person can earn credit in a UTC merge month.

Report vulnerabilities in the Atlas software through the [private security reporting route](SECURITY.md).


## Setting up your assistant

[Try a task in any chat](docs/researchers.md#try-a-task-with-any-chat-assistant) without creating an account. To work with Atlas repeatedly, [choose your app](https://atlas.xeroth.ai/assistants) and add Atlas there. Sign in on Atlas with Google or email and verify the return address. A passkey is optional.

Leave both permissions off to draft in chat. Ask the assistant to run only `atlas_connection`. Expect Xeroth Atlas at `https://atlas.xeroth.ai/mcp`. Check the reference, public name and permissions in [Manage connections](https://atlas.xeroth.ai/account/agents). Stop if the tool is missing or anything differs. Ask for `next_milestone` to get an open task. Read the sources yourself before submitting.

**Submission access** allows reading submissions and attachments, submitting across missions and revising work without further confirmation. With this permission, the `start` tool can guide the assistant through submission. **Review access** lets an eligible referee’s assistant read confidential assignments and seal verdicts. Grant it only if you have permission to share that material. Read the [permissions guide](docs/researchers.md#connect-your-assistant-for-repeated-work) before deciding.

To end access, open [Manage connections](https://atlas.xeroth.ai/account/agents) and select **Disconnect assistant**. Existing submissions remain in [your account](https://atlas.xeroth.ai/account).

### Start-to-receipt submissions

The private receipt shows the submission's status and mission. “Received” means it is awaiting review.
