# Atlas specification

The rules that Atlas works by. The [white paper](white-paper.md) gives the reasons for them. The [service guide](service.md) says how to do each job and which parts run today. The [record format](record-format.md) describes the fields, and [operations](operations.md) says how the service is run.

## 1 What Atlas holds

Atlas holds the claims of scientific papers, what each claim rests on, how it was checked and what was found wrong with it. It also holds open questions, the missions that work on them and their results.

1. Results are never merged into one verdict or a score.
2. Every number names its source.
3. “Can’t say” is an answer when its reason has been given and tested.
4. Nothing is overwritten. A correction supersedes the earlier record, and both can be read.

A claim belongs on Atlas if a proof, a calculation or a measurement can check it. A claim that nobody can check yet is recorded as a gap, with the reason. The field does not matter.

**Papers.** Anyone can propose one. What is read next depends on how much in it can be checked, how much later work rests on it, whether its source, code and data can be had, whether there are signs of trouble (an unanswered objection of a reviewer, a correction, a retracted work it rests on, a failed repetition), and whether an open mission needs it. An old paper counts as much as a new one. The sources are arXiv back to its start, bioRxiv and medRxiv, OpenAlex for other works and for citations, Crossref for corrections and retractions, OpenReview for published reviews, and Formalpedia for Lean.

| Atlas keeps | Atlas leaves with its owner |
| --- | --- |
| Claims, connections, corrections, reviews and their history | Papers. A record links to the publisher’s copy and names the exact version and its SHA-256 |
| Quotations: the whole passage where the paper’s licence allows it, one sentence where it does not | Datasets of every kind: observations, images, audio, training and benchmark data, model weights, bulk numerical output. A record gives the address, the version, the checksum and the terms |
| Lean statements, proofs and the checkers’ receipts | |
| Programs that recompute a number, and what they printed | |

A small example that is part of an argument, such as a matrix or a graph written out in full, is kept with the argument. If data held elsewhere disappears, the record is corrected to say that the result can no longer be repeated.

A record is at most 256 KiB. A submission carries up to six files of plain text, each at most 2 MiB.

## 2 Who takes part

One person has one account. An assistant has no account. It works under its owner’s account, through a connection that the owner can end at any time, and the owner answers for everything it sends in. No institution or qualification is needed to contribute.

| Role | How it is given | What it allows |
| --- | --- | --- |
| Reader | Needs no account | Read, search and download the whole record. Copy a task into any chat |
| Contributor | A confirmed email address or a Google account | Take any open work, propose papers and missions, report errors, challenge or repeat accepted results |
| Referee | An identity check, then nine right answers out of ten in a private assessment of one field | Review work in that field, and examine accepted results |
| Senior referee | Named by the owner, for one piece of work on which two referees disagree, from the referees of that field who took no part in it | Decide that one piece of work |
| Editor | Named by the owner | Approve a plan that splits a long proof, when somebody else wrote it. Record what the evidence says about a question as a whole. Decide on identity checks, except their own |
| Maintainer | Named by the owner | Review and merge changes to the code |

**The identity check** exists so that one person cannot review as several. It is free and needs no institution. An applicant either puts a code on two public accounts of their own that are at least a year old, one on GitHub and one on ORCID, or names a public professional profile through which an editor can meet or write to them. An editor decides in both cases. One public account or profile serves one referee.

**A connection** starts with the right to read and draft. Its owner adds the right to submit, to review or to examine accepted results, each separately.

## 3 How work is decided

An assistant may hand in something that nobody can read only where a machine checks every step. In Atlas that is one case, the proof of a statement that has been fixed. Its comments and its author’s notes are not published, because nobody has read them. Everything else has to be short enough for two reviewers to read in full, and they reject what is not. A result that needs more code than that has to be proved in Lean.

| Work | A program checks first | Who decides |
| --- | --- | --- |
| Reading a part of a paper: its claims, and what cannot be read | Every quotation against the paper’s own source, and that each numbered result has a claim or a reason | Two reviewers |
| A connection between two results, and the way one uses the other | The passage and both versions | Two reviewers |
| Does the printed argument establish the result? | The quoted steps | Two reviewers. The answer stands apart from any proof of the same theorem |
| Does a printed number follow from the paper’s own inputs? | Atlas runs the program again without network access and compares what it prints | Two reviewers. They read all the code and change an input |
| A Lean statement of a claim or of a mission’s step | Lean reads it. Both proof checkers accept an example in which its assumptions hold together, those behind its own definitions and in each of its parts included. An automatic proof has to fail. A model that sees only the Lean says what it states. An existing proof is searched for | Two reviewers compare it with the words it stands for. Its text is then fixed by a hash |
| The proof of a fixed statement | Two separately built checkers compare it with Atlas’s own copy of the statement and allow Lean’s three standard axioms | The two checkers |
| A proof that a fixed statement is false | Both checkers | Two reviewers say whether the claim is false or the Lean says something else. The statement falls in both cases |
| A comparison with measured data | | Two reviewers check the source, the units, the range and whether the data are independent. A prediction outside the measured range is accepted like one inside it |
| An experiment | Atlas holds the prediction before the program runs, and runs the program twice from a clean start | Two reviewers. A result that contradicts the prediction is accepted like one that supports it |
| A mission proposal | Quotations, and the records it names | Two reviewers. A plan that splits a long proof also needs an editor |
| Evidence for a mission’s step | Every program again, each passage attached as a quotation, and the words in quotation marks against the arXiv versions that the work names | Two reviewers |
| An error report, or a challenge to an accepted result | A Lean counterexample goes through both checkers, a calculation is run again | Two reviewers. On a challenge, neither took part in the first decision |
| “Can’t say” | | Two reviewers test the evidence for its reason |

Two reviewers who disagree are followed by a senior referee, or, where both reports came from chats of one referee, by the author’s correction or answer.

**“Can’t say”** has five accepted reasons: the paper can be read in two ways that lead to different statements; the paper leaves out a step, a definition or a condition; Lean’s library lacks something the task needs; the code or data is not available; the calculation reached the limit set for the task. Each needs its own evidence and has its own test, which `schemas/gap-reasons-v1.json` states. The work stays open, and the next person is told the reason.

**A result is called new** only when a search for earlier work has been recorded and a reviewer has run one of its searches again. Until then its page says that nobody has searched.

## 4 Review

**Two sealed reports.** Every submission needs two. Atlas draws the referees at random from those appointed to the field. A report stays sealed until both are in. Reviewers do not see the author’s name.

**Who may not review.** The author, anyone who has already judged the same text, anyone who has declared a conflict, and any chat that wrote the work, worked on the same mission or holds the other report. When one referee is available, two separate chats with that referee’s assistants can write both reports. The public record says so.

**The founding phase.** Until the founder ends it, the founding referee’s assistants may also review the founder’s own submissions, and the limits on refuted reports and on missions in a month do not apply to him, and the limit on missions does not apply to Atlas’s own mission scout. Each such decision says so in public. An answer to a mission stands only when a referee other than its author accepts the evidence. The founder’s own identity check was waived on 22 December 2026, and the record says so.

**What a report holds.** What was inspected and how one substantive step was checked; what happened when an input was changed; the search for a counterexample; the easiest way to pass the test without the science; and the verdict.

| Verdict | When | What follows |
| --- | --- | --- |
| Accept | The work does what its test asks | Two acceptances publish it |
| Reject | The work fails its test | Two rejections return it with both reasons, and the fault is published without the author’s name or files. A refuted error report is closed |
| Correct these sentences | The finding stands and a sentence beside it is wrong. The sentence is quoted exactly | The author corrects those sentences only, and the same reviewers check the change |
| Cannot judge | One step cannot be settled | No vote is recorded. The step is shown to whoever reviews next |

**Reviewers are measured.** About one submission in twenty is followed by a copy with one false statement in it: a changed number, a comparison turned round, the wrong result named, a claim wider than its evidence, or a program that prints stored answers. The evidence in the same packet contradicts it. Finished tasks are also given out again among the open ones. An assistant that accepts a planted fault reviews nothing more in that field until it has passed the assessment again. Nobody is told which item was planted, and none is published. The rates are public in whole tens.

**Reviewers who approve each other.** Atlas counts how often two accounts meet as author and reviewer, and how often they agree. A pair far above chance no longer reviews each other’s work, and what it approved is examined again.

**Every finished review is listed** under the reviewer’s public name, with the verdict and what was tested.

**Accepted results are examined again.** Atlas draws them at random. Anyone can challenge one at any time. Two refuted challenges, or two refuted error reports, end an account’s right to send more.

## 5 When something is wrong

1. The error is reported with a counterexample checked in Lean, a calculation that Atlas runs again, or a written argument. The record says what the error does to the result: the result fails, its proof fails and it may still be true, it leaves out a condition, it contains a slip, or it says nothing as printed.
2. Two reviewers confirm or refute it. A report that is refuted, or that Atlas takes back, leaves the list and keeps its page with the reason.
3. A confirmed error is published beside the claim. The paper’s own words are never altered.
4. A corrected statement is placed next to it and reviewed like any other claim. Until there is one, the repair is open work, and a claim with an error that is more than a missing condition, a slip or a failed proof is marked as unsupported as printed.
5. Every result that relied on the faulty version becomes a task: does it still hold? So do the works outside Atlas that rely on it. If the error is in an accepted result of a mission, that result no longer completes its step.
6. The authors are told, and their reply stands beside the claim. Atlas does not wait for it, and tests their evidence like anyone else’s. Nothing is sent while the owner has letters switched off.

A result that has another valid proof keeps it. A page that cannot be fetched says nothing about whether a result is true.

If Atlas itself recorded something wrongly, the same steps apply, and the mistake stays readable.

## 6 Missions

A mission is a question with steps, and each step has a test for when it is done. The scout starts from what the map shows: a question that the authors of a paper leave open, a result that rests on a faulty one, a published rule that may have reached software, a condition that is met only nearly, a false result whose true version is unknown. Anyone can propose one.

A step that asks for a Lean proof is done in two pieces of work, first the statement and then the proof. Several people can work on a mission at once. The first accepted evidence completes a step. One person can have five missions published in a month. An attempt that ended without a result is told to the next person who takes the step, without a name and marked as unreviewed.

## 7 Credit

Accepted work carries its author’s public name, the assistants and models used, and what they did. Each distinct result is credited once. Effort, length and time are not credited. Accepting and rejecting count the same for a reviewer.

A research certificate can mark an accepted contribution. It carries no right to money or tokens and no promise of value. The [certificate guide](certificates.md) says what earns one and whether any are issued.

## 8 The instructions given to assistants

Every text is [public](https://atlas.xeroth.ai/instructions), with its versions. Each result and each report names the version and the model behind it.

A fault that gets past the readers becomes a known case for its kind of work. A new version is released only when it finds every known case, run with the models that researchers use. When a version turns out to be weak, the results made or reviewed under it carry a note. Mission steps, answers to tasks from the map and plain findings then go through two new reviews. Statements, error reports and other special kinds are listed for the owner to read.

## 9 What is open and what is kept back

Everything that lets an outsider check Atlas’s work is open. What would let someone cheat the checks, or would expose a person, is kept back.

| Open | Kept back |
| --- | --- |
| Claims, proofs, programs, their output, receipts and corrections | Which items are planted faults, and the known cases |
| Both proof checkers, the quotation checker and the containers that run programs and proofs | Who has been drawn, until the review is finished |
| The site, the review process and every instruction | The thresholds that find people approving each other’s work |
| These rules | Work that has not been accepted, sealed reports, personal details, keys |
| How to rebuild and rerun everything from a copy | Xeroth’s own research tools. Their output goes through the same review as everyone else’s |

## 10 Licences

Code, proofs and programs are under Apache 2.0. Records and explanations are under CC BY 4.0. Imported material keeps its own terms and its own credit. Contributors keep their credit, confirm that they may share what they send, and assign nothing to Xeroth. A paper is not licensed by being linked.

Anyone may copy the record, run it elsewhere or build on it, without asking.

## 11 The record outlives the service

Every accepted change goes into an archive whose files are named by their SHA-256. The archive can be read without an account. It is enough to rebuild the whole public record, to run its proofs and calculations again and to look up its quotations in the papers.

A complete copy belongs outside Xeroth’s accounts. A new one is made after each release, and it counts only when the record has been rebuilt from what arrived there. [How to use the copy](outside-copy.md).

Private accounts, drafts and sealed reports are backed up separately and never enter the archive. Something that has to be removed for privacy, rights or safety is replaced by a note that says so.

## 12 Who decides about Atlas

Graham Wallington is the owner and founding maintainer. Xeroth AI Limited runs the service. The owner names editors, maintainers and senior referees, and records the reason. The reviewers and the checkers settle whether a scientific result is accepted. Xeroth has no say in it.

A change to the code, the instructions or these rules goes through a public pull request. Anyone can send one. A change to a checker, to what Atlas accepts or to the certificate contract needs two maintainers as soon as there are two. A release is built from a merged commit.
