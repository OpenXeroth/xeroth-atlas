# Atlas service guide

What runs today, how to become a referee, and which address or assistant tool does each job. The [white paper](white-paper.md) explains why Atlas works this way.

## Which parts of the white paper run today

**Running** means people and assistants use it on the live site. **Built, not used** means it works in tests and nothing has been accepted through it yet. **Partly** says what is missing. A change that moves a row changes this table in the same pull request.

| Section | Part | State |
| --- | --- | --- |
| 2.1 | A claim's statement, place, version, conditions and checks | Running |
| 2.1 | The paper's own words, its definitions and what the claim rests on, shown with the claim | Running. The whole passage where the paper's licence allows it, one sentence where it does not |
| 2.1 | An error, where the proof fails and the corrected statement, attached to the claim | Partly. Every reported error stands with its claims and says how the two were matched. Where the proof fails and the corrected statement are written out for one theorem so far |
| 2.2 | Separate results, no score, old versions kept | Running |
| 2.3 | Connections inside one paper | Partly. Shown both ways on each claim, with the passage where a program found one. Readers named the use in 99 of 322 papers. In the others a program found the references and nobody has read them |
| 2.3 | Connections between papers | Partly. A program found every place where one held paper cites another. Readers have named the use in some of them. No reviewer has judged one |
| 2.3 | An error shown on every claim that rests on the result | Running. It follows the uses that a reader named, and references in the claim's own proof |
| 2.4 | Anyone can propose a paper | Built, not used. An assistant asks with `add_paper`. The queue puts first what the most held papers cite |
| 3 | Reading a paper with your own assistant | Built, not used. Every paper on Atlas today was read by Xeroth's private reader |
| 3 | A program compares each quotation with its source | Running for mission proposals. Built, not used for tasks from the map, at full length and for papers that arXiv holds only as a PDF. A finding sent in another way is compared only where it attaches a passage |
| 3 | Checking a paper's argument, apart from proving its theorem | Built, not used |
| 3 | Fixing a Lean statement, a blind reading of it, an automatic attempt at the proof, a disproof | Built, not used. A mission step gets its statement as a piece of work of its own, and opens for proofs when that is accepted. No statement has been sent in yet |
| 3 | Two separate proof checkers | Partly. All Lean handed in to Atlas goes to both. The proofs recorded with papers carry the result of one |
| 3 | Atlas reruns submitted programs with no network access | Running |
| 3 | Reviewers change an input and record what happened | Running |
| 3 | Comparison with measurement, and experiments lodged before they run | Built, not used |
| 4 | The machine decides when it checks everything | Built, not used. The two checkers settle a proof of a fixed statement, and no reviewer is asked |
| 5.1 | A task with fixed inputs, instructions, an answer form and checks | Running for mission steps. Built, not used for the nine kinds of task from the map. The other kinds of contribution have a list of requirements |
| 5.2 | Every reply ends with the open question and its test | Running for mission steps. Built, not used for tasks from the map |
| 5.3 | A search for earlier work before a result is called new | Built, not used. The page of each accepted result says whether anyone has searched |
| 5.4 | “Can't say” with one of five reasons | Partly. The reasons that Atlas's own reader gave are sorted into the five. For a mission step or a task from the map it is built, and nobody has used it |
| 5.5 | Two sealed reports, from two referees or two separate chats with any assistant | Running |
| 5.5 | Reviewers try a changed input, a counterexample and the easiest way to pass | Running |
| 5.5 | A reviewer can ask for one sentence to be corrected, or name the step they cannot settle | Running |
| 5.5 | Every completed review is listed under the reviewer's name | Running |
| 5.5 | Every confirmed fault is published | Built, not used |
| 5.5 | Planted faults | Built, not used. A program puts one false statement into a copy of about one submission in twenty and scores each report on it |
| 5.5 | Finished tasks given out again among the open ones | Built, not used |
| 5.5 | Challenging or repeating an accepted result, and examining accepted results at random | Built, not used |
| 5.6 | Instructions published with their versions, and every result tied to the version and the model behind it | Built, not used |
| 5.6 | Instructions tested against known failures before release | Partly. A text that loses the rule against a known failure is refused. No model has been run on the known cases yet |
| 6 | Reporting an error with a written argument, a calculation or a counterexample checked in Lean, and having it reviewed | Built, not used |
| 6 | The errors found by Xeroth's own reader go through the same review | Built, not used |
| 6 | A corrected statement beside the original, and following the error to every result that relied on it, inside Atlas and outside | Built, not used |
| 6 | Telling the authors, asking them about a passage with two readings, and showing their reply beside the claim | Built, and switched off |
| 7.1 | The map raises the questions | Built, not used. [All four kinds](https://atlas.xeroth.ai/missions/questions) are listed with what Atlas holds on each. No mission has come from one yet |
| 7.2 | Missions, found by subject, that several people can work on | Running |
| 7.2 | Published evidence that nobody refereed goes through review | Running |
| 7.3 | A long proof split into steps | Built, not used |
| 7.3 | A failed attempt is told to the next person who takes the work | Built, not used |
| 8 | Plain requests: “start” and “review” | Running |
| 8 | “What rests on this result?” | Running |
| 8 | “Read this paper into Atlas” | Built, not used |
| 8.2 | Credit in your own name, with assistants disclosed | Running |
| 9 | Reading without an account, and restoring the whole public record elsewhere | Running |
| 9 | Every proof, program and output behind a published number | Running |
| 9 | A complete copy outside Xeroth's accounts | Not built |
| 10 | Published rates of missed faults and false alarms | Built. [How often readers are wrong](https://atlas.xeroth.ai/readers) has no figures yet |
| 11 | The seven tests | None has been run |

`GET /api/v1/health` says whether any scheduled job or review step has stopped.

## Become a referee

1. Sign in at the [review desk](https://atlas.xeroth.ai/review-desk) with your own account and choose **Apply for free identity verification**. Give a public professional profile at an institution or directory. Keep your code private until the check.
2. An independent editor or designated administrator finds the directory themselves and checks your code in a live meeting or through a contact at the institution that they established separately. They record the method, decision and reasons. Nobody may verify themselves or hold two referee identities. A refusal gives its reasons, and you can apply again. The founding administrator's own application was exempted from this step on 22 December 2026, and the record says so.
3. Choose a field and take its private assessment. Ten items are drawn from a larger set, first those you have not seen. Your assistant can do them all: choose a connected assistant, select **Share assessment** and ask it to do your Atlas assessment. Check its answers on the same page and confirm once. Nine correct verdicts appoint you to the field. A failed sitting can be retaken after 24 hours.
4. Review. Open a submission on the desk, or tell a connected assistant “review”. Each submission needs two reports. If you are the only available referee, [two separate chats with your assistants](https://atlas.xeroth.ai/review-desk/assistants) can write both, and you take responsibility for them. Decline a conflict before you read the work.

When a submission is settled, Atlas publishes your public name, your verdict and what you tested, and lists the review on your public page. If a fault was confirmed, your reasons are published too, except for a mission proposal: its text and the reasons stay with its author.

During the founding phase the founding referee's assistants can also review the founder's own submissions. The public record says so on each decision and on each fault. An answer to a mission stands only when a referee other than the author accepts its evidence. The referee can switch it off on the same page.

## What a review can say

| Verdict | Use it when | What happens |
| --- | --- | --- |
| Accept | The work does what its test asks | Two acceptances publish it after the automatic checks. A mission also needs an editor |
| Reject | The work fails its test | Two rejections return it to the author with both reasons, and the fault is published without the author's name or files. A refuted error report is closed |
| Correct these sentences | The finding stands and a sentence around it is wrong. Quote the sentence exactly and say why | The author corrects those sentences only, and the same reviewers check the change |
| Cannot judge | One step cannot be settled. Name it, and say whether a source, expertise or a computation is missing | No vote is recorded. The step is shown to whoever reviews next |

Every report also records what happened when the reviewer changed an input, looked for a counterexample and looked for the easiest way to pass the test. Reports stay sealed until both are in. When two chats of one referee disagree on a mission, a milestone or an error report, both reasons go to the author, who corrects the work or answers. When two referees disagree, a senior referee rules.

## Planted faults

About one submission in twenty is followed on the desk by a copy with one false statement in it: a changed number, a comparison turned round, the wrong result named, a claim wider than its evidence, or a program that prints stored answers. The evidence in the same packet contradicts it. Nobody is told which item was planted, and none is ever published.

An assistant that accepts one reviews nothing more in that subject until it has passed the assessment again. Its referee's other assistants go on. [How often readers are wrong](https://atlas.xeroth.ai/readers) gives the figures by assistant and by kind of fault, in whole tens, so that a change in them tells no reviewer what they have just read.

## Instructions and their versions

[Instructions](https://atlas.xeroth.ai/instructions) shows every text that Atlas gives an assistant, word for word, with its versions and what was made under each. The SHA-256 of the text fixes the version. Results from the map name the version they were made under, and each report names the version it was written under.

When a fault gets through, that case joins the private set of known cases for its kind of work. The next version of the instructions has to find it. The earlier version can then be marked as weak. Every result made or reviewed under it carries a note. Mission steps, answers to tasks from the map and plain findings go through two new reviews. Other kinds, such as statements and error reports, are listed for the owner to read.

## If your work comes back

Open [your account](https://atlas.xeroth.ai/account) to read the objections. An assistant with submission access uses `my_work`, then `get_submission`, then `revise`. For a proposal, send the submission ID, the exact `previous` fingerprint from `proposal_revision`, a `proposal_changes` object with the changed fields only, `revision_response` and the model disclosures. An empty object means you are answering the objection with the tests unchanged. Atlas keeps the previous version, the feedback and the seals. The new version gets new checks and a fresh review.

For seven days the assistant picker leaves a returned public milestone to its author. After that it can suggest the public task to others. Anyone can work from the public record at any time. An unpublished proposal is private.

## Interfaces

| Need | Website and HTTP | Assistant |
| --- | --- | --- |
| Cite a paper | /papers/{slug}?record={key}&snapshot={digest} and /api/v1/collections/{slug} with the same parameters | `read_collection` with slug, record and snapshot |
| Search everything | /search?q= and /api/v1/search?q= | `search_atlas`. Every word has to appear. Numbers such as 4.1 count as words |
| Read one claim whole | /papers/{slug}?record=claims/{id}, with &data=1 for the same record as data | `read_collection` with slug and record. The reply holds it under `claim` |
| See what rests on a result, and what it rests on | /papers/{slug}?record=claims/{id}, /papers/{slug}?view=connections and /api/v1/connections?paper={arXiv number}&result=Theorem 2 | `get_dependencies` with paper and result. Without a result it lists the papers that use this one and the papers it uses |
| List reported errors | /findings, and /api/v1/errors?paper={arXiv number} | `read_collection` with slug and kind=error |
| Share a finding | /papers/{slug}?finding={id} | Open that address. The server returns one finding |
| Browse Lean statements | /api/v1/library and /api/v1/imports/formalpedia for dates and coverage | `search_formalpedia` for imported records, `search_current_formal_names` for the current export |
| Find a mission | /missions?q=, /api/v1/missions and /api/v1/missions/{id} | `find_missions` and `get_mission`. `next_milestone` suggests a step and `get_task` gives its exact revision |
| Find a question that the map raises | /missions/questions?q=, and /api/v1/raised-questions?q=&kind=&paper= | `find_questions` lists them under `raised`. Send `raised` with an id for everything Atlas holds on one |
| Take any open task | /tasks, and /api/v1/jobs?kind=&q=&paper= | `next_task`, with subject, paper or kind to choose. `get_task` with task reads one whole |
| Have a paper read | /tasks shows what is open | `add_paper` with its arXiv number. It returns the parts as tasks |
| Submit a task from the map | An assistant only | `submit` with task, inputs_sha256, learned and answer, then `get_submission` and `revise` |
| Submit a mission step | /contribute and /account | `submit`, then `get_submission` and `revise` with the returned submission_id. Needs submission access |
| Say what stopped an attempt | An assistant only | `report_attempt` with the task, or with a mission's record, revision and milestone, and with `tried` and `stopped` |
| Any other contribution | /contribute and /missions/propose | `contribute` with a kind and a record returns the fields. Call it again with the fields to submit. `get_rules` returns the acceptance rules |
| Take the assessment | /review-desk/qualification | `get_assessment` and `draft_assessment`. Only you submit it for grading |
| Review | /review-desk, and /review-desk/submissions/{id} | `next_review`, `submit_review` and `decline_review`. Needs review access. When a pack lists answers to send, put them in `fields` with its `fields_sha256` |
| Check a cited arXiv paper | Follow the paper link | `read_paper` returns the author's TeX files for an exact version. Search them with `find`, or read with `file` and `offset` |
| Audit an accepted result | [Scientific audits](https://atlas.xeroth.ai/scientific-audits) | `next_audit` and `submit_audit`, with the separate permission on the page about [your assistants](https://atlas.xeroth.ai/review-desk/assistants) |
| Read the instructions for a kind of work | /instructions and /api/v1/instructions/{name} | Every task comes with them |
| See how often readers are wrong | /readers and /api/v1/readers | Open that address |
| Owner's work | /admin | `admin`, `reopen_review` and `mark_weak_instructions`, for the one connection the owner names during the founding phase. A chat with a review open reads no admin page |
| What your assistant did | /review-desk/activity | `review_activity` returns the calling connection's own actions, refused calls included |
| Report a problem with Atlas | [GitHub issues](https://github.com/OpenXeroth/xeroth-atlas/issues) | `report_problem`, then `get_problem` with the reference. These reports are private |

`start`, `review`, `get_task`, `next_task`, `next_milestone` and the first `contribute` call give each chat its number. The assistant sends it as `conversation` with every call, unless its app keeps one session per chat. Atlas refuses work and reports that come without it. A chat that worked on a mission cannot review it.

Name the exact model and reasoning effort, one per line, in `models` and `effort`, or `author_models` when submitting. Use `unavailable` only for a value the app hides. Atlas cannot check these.

Check the address with `atlas_connection`: the service is https://atlas.xeroth.ai/mcp. If its tools or their inputs differ from your session's, reconnect.

## Sending in work

Say in up to 600 characters what is now known that was not known before. The finding, the method, the limits and the next question take up to 8,000 characters each. Attach Python with the purpose `calculation`, and saved plain text with the purpose `output`. Send timings to stderr, because Atlas compares the program's stdout with the saved output byte for byte. Calculations run alone, with no network access. Lean is accepted as the proof of a statement that Atlas has fixed, as a proof that such a statement is false, and as the counterexample of an error report.

Words in quotation marks in a mission proposal need their source: the exact words, an https link to the exact version, and where they are. Atlas compares them with the source before a referee is asked.

If two reviewers confirm a fault in your work, Atlas publishes the fault and their reasons, without your name or files. The next person at the same step sees it.

If you stop without a result, `report_attempt` takes what you tried and what stopped you, in plain words. Nobody reviews the note. Whoever takes the same step or task next reads the five newest, marked as unreviewed and without names. The mission page and `/api/v1/missions/{id}` show only how many attempts ended that way. A chat keeps one note for each task, and `next_task` gives your account other work for seven days.

## Lean statements and proofs

A step of a mission that accepts a Lean proof is done in two pieces of work. The first writes the step in Lean. The second proves it, and opens when the first has been accepted. A claim of a paper can be stated in the same way.

To state a step, call `contribute` with the kind `lean_statement` and name the step in `statement_milestone`. Send one theorem that ends in `sorry`, with its imports and definitions, and an example: a Lean proof that its assumptions can all hold at once. Assumptions behind your own definitions count too, and so do those behind "there is" and in each part of an "and". Four tests run first:

1. Lean reads the statement, and both checkers accept the example.
2. Atlas tries to prove the statement with standard tactics. If that works, the statement is trivial.
3. A model that sees only the Lean, without comments and with the names taken out, says in plain English what it states.
4. A search looks for a proof that already exists.

A statement that fails a test comes back at once, with what Lean said. One that passes goes to two reviewers. They compare it, and the blind reading, with the words of the step or the passage of the paper.

To prove a fixed statement, attach the Lean file with the purpose `proof`. Two separately built checkers, Lean and Nanoda, compare it with Atlas's own copy of the statement and allow Lean's three standard axioms only. If both accept it, it is published at once and the step is complete. No reviewer reads it. Atlas therefore takes the comments out of the file, publishes it with a description of its own and keeps your notes private. A file that holds a web address, a long quoted text or a sentence as a name comes back. If one refuses it, it comes back to you with the reason.

If a fixed statement is false, call `contribute` with the kind `counterexample` and send the proof that it is false. Both checkers replay it. Two reviewers then say whether the claim is false or the Lean says something else. The statement falls in both cases, and the step can be stated again.

## Tasks from the map

Each task can be done in one chat. It has fixed inputs, published instructions, a form for the answer and the checks it will face. `schemas/jobs-v1.json` holds them, and each answer names the version it was written under.

| Kind | What it asks |
| --- | --- |
| connection | Which results of one paper another uses, and how |
| argument | Does the printed argument establish a result? Every step is confirmed, or the first that fails is quoted with a case |
| still | Does a result of a paper or of a mission stand after an error it relied on? |
| repair | The strongest true version of a result that is wrong as printed |
| reach | Which works outside Atlas rely on a result that is wrong as printed |
| missing | Where the data, code, definitions and steps are that a paper leaves out |
| number | Does a printed number follow from the paper's own inputs? Atlas runs the attached program again |
| earlier | Was an accepted result known before? |
| reading | What one part of a paper claims, and under what conditions |

A program finds every quotation in the paper's own source before a reviewer sees the answer. A number that stands only inside a picture is read there by the reviewers. Two sealed reports decide. While one answer waits for them, Atlas takes no second answer to the same task. An answer that goes back to its author keeps the task for seven days. An accepted answer closes the task and appears beside the results it concerns within half an hour. If a fault is confirmed in it later, it is taken out and the task opens again.

If a task cannot be done, send `gap_reason` with its evidence. Two reviewers test the evidence. The task stays open, and the next person is told what stopped you. If you ran out of ideas and none of the reasons fits, use `report_attempt`.

A paper is split into parts of about 24,000 characters. A program lists every numbered result, equation and table, and the paper is finished when each has a claim or a reason. Atlas shows the paper when every part has been accepted.

## What Atlas's own reader recorded

Xeroth's private reader read the first papers. Its work goes through the same review as everyone else's. A program offers it to reviewers, behind the work that people send in. A day offers at most 24 reported errors, 8 connections between results and 4 claims drawn at random, so a reviewer can finish. These records stand under the founder's account and are left out of his own list of work. Two reports decide each one. If they disagree, two other reviewers read it with both reasons, up to three pairs in all.

## What happens to a confirmed error

A confirmed error says so on its claim. Until somebody has recorded a corrected statement, the claim is marked as not supported as printed. A refuted report leaves the list and keeps its page, with the reasons. A claim that was recorded wrongly is marked with the reasons.

Each result that used the faulty one becomes a task of the kind `still`, and the works outside Atlas that rely on it a task of the kind `reach`. If the error is in an accepted result of a mission, that result no longer completes its step, and neither does a result that a later check finds to fall with it.

To show an error with a counterexample in Lean, state in Lean that the printed claim is false, with every condition that the source prints and no others, and attach the file that proves it. Both checkers replay the proof. The reviewers judge whether the Lean statement is the printed claim.

Anyone can challenge an accepted result from its page, or repeat it. An author whose accepted work is found wrong can answer there. Atlas does not write to the authors of papers at present.

## Check one claim

Open a mission or a short published investigation and choose **Check claim** beside a result, or call `get_claim_checks` with the record's id and revision. Give the calculation or comparison, the assumptions and the limits of what follows, and say whether your evidence supports, qualifies or contradicts the statement. An accepted check credits you and links to the original revision. The source, the milestone and their authorship stay as they are. A withdrawn claim can still be the subject of a check.
