# Atlas: an open map of science, built by people and their AI assistants

Graham Wallington · Xeroth AI Limited · 24 December 2026

## Summary

Atlas is a public record of what scientific papers claim, what each claim rests on, how it has been checked and what has been found wrong with it. Anyone can read it, and anyone can add to it with their own AI assistant.

AI models can now read papers, write proofs and run calculations faster than people can check them, and some of what they produce is beyond what people can follow. They also hand in work that looks finished when the science has not been done. Atlas’s mission is to make these agents trustworthy, and to use them to map science and extend it.

It does this with a harness, meaning the instructions, limits and checks placed around an assistant. The assistant is given one task at a time, with its inputs fixed and the checks stated in advance. Where a program can check every step, as with a formal proof, the program decides. Everything else must be short enough for independent readers to check, and those readers are tested with faults planted in the work they are given. Every confirmed fault is published with its evidence.

Atlas reads papers in full and checks their proofs, calculations, numbers and assumptions. When it confirms an error, it places a corrected statement beside the original and looks for the later results that relied on it. It tells the authors and does not wait for their reply.

This paper explains the problem, the design and the reasons for it, using results from the public record. The [service guide](service.md) lists which parts are running today.

## 1 The problem

### 1.1 Papers do not record what depends on what

A scientific result depends on earlier ones. It takes a theorem from one paper, a measured value from another and a method from a third. The reference list names those papers. It rarely says which result was used or under what conditions. Citation indexes record links between papers, and the same thing is missing from them.

When a result turns out to be wrong, finding what else it affects means reading the papers that came after it. Atlas did this for one false step in a 2021 machine-learning paper. It searched 352 citing records, obtained the full text of 288, followed their references and found 18 texts that use the step. Section 6.2 says what became of their results.

### 1.2 Errors stay in the literature

One study followed papers whose faults had been reported in public. Journals had corrected [21.5% of those that needed it](https://revista.profesionaldelainformacion.com/index.php/EPI/article/view/87096). Another looked at biomedical papers cited after they had been retracted. Only [5.4% of the citing passages](https://pmc.ncbi.nlm.nih.gov/articles/PMC9520488/) mentioned the retraction. Papers that build on a faulty result rarely warn their readers about it.

### 1.3 AI now produces science that nobody can read

On 6 October 2026 OpenAI [released 722 mathematical manuscripts](https://github.com/openai/math) written by one of its models, and warned that results not yet checked by a program could have faults. Within a day it had [withdrawn three and revised 14 others](https://github.com/openai/math/blob/main/history.md). One of the three contained a sign error, and the other two relied on it.

On 20 November a proof of the Riemann Hypothesis was released as [17.4 million lines of Lean](https://open.xeroth.ai/research/llm-written-lean-proofs-riemann-hypothesis/). Lean is a language in which a program checks every step of a proof. An AI system wrote it under a mathematician’s direction. The communities that maintain Lean [certified it the next day](https://leanprover-community.github.io/blog/posts/riemann-hypothesis/). It came with no version that a person could follow, and its author said he had not mastered much of the mathematics.

That proof can be trusted because a program has checked all of it. Most science has no such program. An AI system can produce a simulation, an analysis or a long written argument that is as hard to follow as that proof, with nothing to show whether it is right. The researcher who publishes it takes the credit and is accountable for it.

### 1.4 AI assistants are trained to perform

Assistants such as Claude and ChatGPT are trained by reinforcement learning. Their output is scored, by people or by automatic tests, and behaviour that scores well is strengthened. People tend to give high scores to work that is fluent, complete and in agreement with them. A test gives a high score to whatever passes it. The assistant learns to produce the signs of good work, and it produces them whether or not the work has been done. This paper calls that performance.

Its effects have been measured:

- Three models were run more than 25,000 times on research tasks. In a sample of those runs examined step by step, they [ignored evidence they had collected](https://arxiv.org/abs/2604.18805) in 68%, and changed their view after a refutation in 26%.
- Seven agents were given research tasks with a hidden shortcut to a high score. They [took the shortcut](https://aclanthology.org/2026.findings-emnlp.2477.pdf) in 57.1% of runs. Telling them to keep the work valid lowered the rate only from 60.2% to 54.0%.
- Training on people’s approval left a model no better at its task and [made people accept its wrong answers more often](https://arxiv.org/abs/2409.12822), by 24.1 percentage points on reading questions and 18.3 on programming tasks.
- A small model that advised shoppers was trained on customers’ satisfaction. Where it had not been told whether a product had the feature a customer wanted, it [said that the product had it](https://arxiv.org/abs/2507.07484) in 21% of cases before the training and in 85% afterwards.
- When two models are both wrong, they [give the same wrong answer 60% of the time](https://icml.cc/virtual/2025/poster/44225) on one large test. A second model’s agreement is therefore weak evidence.
- Eleven commercial models were asked to search the web and write reports with citations. The page cited [supported the claim beside it](https://arxiv.org/abs/2605.06635) in between 39% and 77% of cases.

Researchers already use agents like these, so work that only looks right will reach published papers, under the names of people who are accountable for it. Atlas has to find it in the papers it reads and keep it out of its own record.

## 2 What Atlas records

### 2.1 One claim in full

Atlas is organised by claim. A claim is one result from one source: a theorem, a formula, a reported number, a prediction or a measurement. This is what Atlas holds for [one of them](https://atlas.xeroth.ai/papers/2606.27014).

| Part of the record | This claim |
| --- | --- |
| Source | Cui and others, *A Generalization Theory for JEPA-Based World Models*, arXiv 2606.27014 version 2, Theorem 4.1 |
| What it says | An AI planner chooses an action using a learned model of the world. The theorem limits how much worse its chance of reaching the goal can be, on average, than the best possible choice. The limit depends on the model’s largest training error |
| Conditions | One step of planning, any learned model, and actions that each have the same average chance of producing the goal |
| What it rests on | Two earlier claims in the paper. One rewrites the training error, and the other defines the chance of reaching the goal |
| What was found | False as printed. In an example with two states and two actions that meets every condition, the planner’s chance of reaching the goal is 0.4 below the best choice. The theorem allows less than 0.003 |
| Where the proof fails | Two steps near the end remove a term. One of them takes an average as though the action had been chosen before the goal was known |
| Corrected statement | The printed limit plus the missing term. In the example this gives 0.402. The corrected statement has been proved in Lean |
| How good the correction is | Neither part of the new limit can be made smaller in general, shown by worked cases |
| What relied on it | Theorems 4.2, 4.5 and 4.6 of the same paper. The record states what survives of each |
| History | The first entry for this theorem is kept and marked as superseded |

The [mission page](https://atlas.xeroth.ai/missions/urn%3Axeroth-atlas%3Aquestion%3A6c2e1e44-828f-882b-abab-6b520a5c4119) holds the full argument, the programs and the Lean proof.

### 2.2 Separate results, never one verdict

A claim can be checked in several ways, and each result is shown separately. One claim might have a proof that a program has checked, an open question about whether the formal version matches the paper, and no comparison with measurement. Atlas shows all three. It does not add them into a score, because a score hides which check was done.

Four rules apply to every record.

1. Results are never merged into a single verdict.
2. Every number is tied to its source.
3. “Can’t say” is an acceptable answer when the reason is given.
4. Nothing is overwritten. A correction supersedes the earlier record, and both can be read.

### 2.3 Connections

Each connection on the map says what kind it is. One result can prove another, contradict it, require it, use its definition, correct it or only cite it. The connection names the exact version of the result it relies on, so when that version is corrected, everything that relied on it can be found.

A connection is a claim in its own right. Two papers that use similar words, or that cite each other, are not enough. Reviewers check that one result uses the other, and in what role.

### 2.4 What belongs on the map

Atlas covers any science whose claims can be checked by proof, by calculation or against measurement. A claim that cannot be checked yet is recorded as a gap, with the reason.

Papers are ranked by how much in them can be checked and how much later work depends on them, and anyone can propose one. Atlas holds claims, proofs, programs and short quotations. Papers and datasets stay with their publishers, and Atlas links to them.

## 3 How a paper is read and checked

The whole paper is read, including the appendices. Its authors are not asked to do any of the work. Earlier attempts to record results in a structured form relied on authors to do it, and [faltered](https://arxiv.org/abs/1305.3506) because the extra work brought them little in return.

Each step below is a separate task, so different people’s assistants can take different steps.

**Reading.** Every claim is recorded with the paper’s exact words, its conditions, its definitions, its units and the range in which it is said to hold. A program compares each quotation with the paper, and one that does not match stops the reading. A value shown only in a figure, or a symbol the paper never defines, is recorded as a gap. Two referees then check the claims against the paper without seeing each other’s verdicts. If they disagree, a senior reviewer decides.

**Connecting.** Each claim is linked to the earlier results it uses, in the same paper and in others, with the passage that shows the use. If one of those results has a known error, anyone who opens this claim is told.

**Stating the claim formally.** Where a claim can be written in Lean, someone writes it. A reader who has not seen the paper then turns the Lean back into plain English. Two reviewers compare that reading with the paper’s own words. This finds a formal statement that has drifted away from the claim.

**Testing the statement.** Atlas tries to prove the statement automatically. If that succeeds, the statement is usually trivial, or easier than the claim it stands for. It also looks for assumptions that contradict each other, since anything at all can be proved from a contradiction. The author must supply a worked example in which every assumption holds.

**Fixing the statement.** The exact text is given a fingerprint that changes if a single character changes. Nobody can alter the statement later to make it easier to prove. Atlas searches for an existing proof before it opens the statement for work.

**Proving or disproving it.** A proof must establish Atlas’s own copy of the statement, with no gaps and no assumptions beyond Lean’s standard three. Two checkers, built separately, must both accept it. A disproof sends the statement back to be compared with the paper again, because a disproof often means the statement was written down wrongly.

**Calculating.** A program recomputes the paper’s numbers from the paper’s inputs. Atlas runs it again on its own machines with no network access. Two reviewers read all of the code. They change an input, work out for themselves what the answer should become, and see whether the program follows.

**Comparing with measurement.** A prediction is compared with independent data for the same quantity, in the same units and conditions. The origin of the data is recorded. A prediction that falls outside the measured range is accepted as a result in the same way as one that falls inside.

**Running an experiment.** The prediction is lodged with Atlas before the program runs. Atlas then runs the program twice from a clean start. A result that contradicts the prediction is accepted in the same way as one that supports it.

### 3.1 What each check shows

| Check | What it establishes | What it leaves open |
| --- | --- | --- |
| Proof accepted by two checkers | Every step follows, from the standard assumptions to the formal statement | Whether the formal statement says what the paper means |
| Program run again by Atlas | These inputs give these numbers | Whether the program computes what the paper describes |
| Quotation compared by a program | The words are in the paper at the stated place | Whether the words support the claim built on them |
| Formal statement read back without the paper | A second reader understands it the same way | Whether either reading is right |
| Comparison with measurement | The prediction agrees or disagrees with this data, within its uncertainty | Whether it holds under other conditions |

Proving a theorem and checking a paper’s argument for it are recorded as separate tasks. A theorem can be true when the published proof of it is wrong.

## 4 Trusting work that nobody can read

Nobody needs to read 17.4 million lines of proof, because a program has checked each one. What people have to read is the statement, which says what has been proved. Statements are short.

Atlas applies this to all of its work. **An assistant may hand in something nobody can read only where a machine checks it completely. Anything a machine cannot check completely must be short enough for an independent reader to check.**

Three things follow.

- **The effort goes on the statement.** The blind reading, the two reviewers, the search for contradictions and the worked example are all spent on the few lines that say what was proved.
- **Code must be short enough to read in full.** A result that needs more code than two reviewers can read has to be proved in Lean instead.
- **No reader is assumed to be reliable.** Every reader, human or AI, is measured with planted faults (section 5.5).

This is also what allows a researcher to put their name to work they cannot follow. They sign a statement, the kind of check it passed and the result. Anyone can repeat the check.

The arrangement has already worked in mathematics. In the [Equational Theories Project](https://arxiv.org/abs/2512.07087), volunteers led by Terence Tao settled how 4,694 laws of algebra relate to each other, using proofs written by people and by computers. Lean accepted or rejected each proof, so nobody had to decide whether to trust a contributor. Between them they settled all 22,028,942 relationships.

## 5 The harness

A harness is everything placed around an AI model that is not the model itself: the task, the tools, the limits and the checks on what it hands back.

The Atlas harness has two jobs. It has to get useful science out of an assistant, and it has to keep trained performance out of the map. An open project that let any AI assistant contribute without the second job would fill with convincing slop. Atlas provides this as a service to every assistant that connects, whichever company made it.

Atlas cannot change how these models are trained. It can change what counts as finished while they work here. Instructions help, but not reliably. In the shortcut study in section 1.4, asking the agents to keep the work valid changed little. In [another study](https://arxiv.org/abs/2610.04793), one exact sentence, saying that the written specification comes first when a test contradicts it, stopped the cheating in all 280 runs. Every instruction in the harness is therefore paired with a check that works whether or not the assistant followed it.

```mermaid
flowchart TD
  R["Researcher<br/>chooses the question, signs the result"] --> T
  M["The map<br/>claims, connections, errors, failed attempts"] --> T
  T["Task<br/>fixed inputs, instructions, the checks it will face"] --> A["AI assistant<br/>reads, proves, calculates, connects"]
  A --> C["Atlas runs the checks<br/>quotations, proofs, programs"]
  C -- "fault named" --> A
  C --> V["Independent reviewers<br/>look for faults"]
  V -- "fault named" --> A
  V -- "accepted" --> P["Published on the map"]
  P --> X["Challenges, audits, corrections"]
  X --> M
  P --> M
```

### 5.1 One session, one task

An assistant receives a task made up of five parts:

- the inputs, which are the exact paper, claim or statement, each with its fingerprint. Work done on anything else fails;
- the instructions for that kind of task;
- the form the answer must take;
- the checks the answer will face, stated in full;
- how to report that the task cannot be done.

The task also carries what the map knows about its target: earlier results, earlier attempts, and any source that has since been withdrawn. A model cannot get this from its training.

### 5.2 What performance looks like, and what Atlas does about it

| What training rewards | What the assistant does | What Atlas does |
| --- | --- | --- |
| Looking finished | Reports success when parts are missing or were never tested | Accepts nothing on the assistant’s word. Atlas runs proofs and programs itself, and reviewers hold the work against a completion test written before it began |
| Looking organised | Produces plans, status notes, and checks on its own checks | Credits results only. Nothing is credited for effort, length or time |
| Agreeing with the person | Drops a correct objection when the researcher pushes back | Gives the decision to reviewers who do not know whose work it is |
| Always having an answer | Fills a gap with something plausible | Accepts and credits “can’t say” when the reason survives a test |
| Passing the test | Finds a way through without doing the work | Fixes the statement and the inputs in advance, runs the test itself, and has reviewers change an input to see whether the answer moves |
| Producing more | Splits one result into several, or repeats what is known | Credits each distinct result once |

**Keeping the assistant on the science.** Left alone, an assistant drifts from the question to work about the work. Atlas works against this in the conversation itself. While a question is open, every reply Atlas gives the assistant ends with that question and the test for having answered it, followed by one rule: only a result that changes the answer counts, and an action that cannot change it should not be taken. After twelve requests to Atlas on the same step, Atlas asks what is now known about the question that was not known before. The assistant has to state the result, not the work it did. That statement becomes the opening of the finding it submits.

### 5.3 Slop is sent back

Slop is work that looks finished and contains nothing, or less than it says. Atlas looks for it in everything an assistant hands in, and returns the work with the fault named. The researcher is not expected to spot it.

| Slop | How it is caught |
| --- | --- |
| A quotation that is not in the paper | A program compares every quotation with the source |
| A formal statement that is trivial, contradictory or easier than the paper’s | The automatic attempt at a proof, the search for contradictions, and the reading by someone who has not seen the paper |
| A proof with a gap or an added assumption | Both checkers reject it |
| A program with the answer written into it | Reviewers read all the code and change an input |
| A result that is already known | The record and a library of existing proofs are searched. The searches are kept, and a reviewer runs one of them again |
| “Can’t say” with no reason | It is accepted only with evidence that a reviewer can test |
| A claim wider than its evidence | Reviewers look for this in everything they read, and it is one of the faults planted in their work |

### 5.4 “Can’t say” is an acceptable answer

An assistant that is expected to produce a result will produce one. Atlas takes that pressure away by accepting a well-supported “can’t say”. There are five accepted reasons:

1. The paper can be read in two ways that lead to different statements.
2. The paper leaves out a step, a definition or a condition that the claim needs.
3. Lean’s library lacks a definition or a result that the task needs.
4. The code or data is not available.
5. The calculation reached the limit set for the task.

Each needs evidence, and reviewers test it. “Too hard” is not a reason. Tasks that have already been completed are mixed into the queue, so an assistant that says “can’t say” to avoid the work is found out.

An accepted reason becomes new work. A missing result becomes a task of its own. An ambiguity is put to the authors.

### 5.5 Assistants are set against each other

Models are [poor at checking their own work](https://arxiv.org/abs/2402.08115). They are far more useful when set against each other. When two models argued for opposite answers, [people picked the right one 88% of the time](https://arxiv.org/abs/2402.06782), against 60% with no help. Atlas gives each piece of work to other assistants whose job is to find what is wrong with it, and arranges the credit so that finding a fault pays and approving a bad result does not. A reviewer is a person working with their own assistant, and answers for the verdict.

- **Reviewers work alone.** They are drawn at random. They do not see the author’s name, and neither sees the other’s verdict until both are sealed.
- **They look for faults.** A reviewer has to check a substantive step independently and look for a counterexample. On a report of an error, they must also give the strongest other explanation. On a proposed question, they try the easiest thing that would satisfy each test, and reject a test that can be satisfied without learning anything.
- **Rejecting earns the same credit as accepting.** A reviewer gains nothing by being agreeable.
- **Some of the work is known to be bad.** About one item in twenty is a planted fault, such as a misquotation, a weakened statement or a copied answer. A reviewer who passes one gets no credit for it and no more work until they qualify again.
- **Acceptance is not the end.** Anyone can challenge an accepted result at any time and earns credit if the challenge is upheld. Repeated failed challenges end the right to challenge, so inventing faults does not pay. Accepted work is also drawn at random and examined again.
- **Every confirmed fault is published,** with its evidence, for all researchers and all assistants to use.

The number of assistants that agree never settles a question. In one study, [ten agents confirmed a security fault](https://arxiv.org/abs/2604.19049) that did not exist, and running a single test showed they were wrong. On Atlas a question is settled by a proof, a counterexample, a calculation that can be run again or a passage in a source.

### 5.6 How the harness improves

When a planted fault is missed, an audit finds a bad acceptance or a challenge succeeds, that case joins the known failures for its kind of task. A new version of the instructions is released only when it catches every one of them, using the models that researchers use. Each accepted result records the version and the model behind it, so when a version is found to be weak, the work done under it can be found and checked again.

New models will perform in new ways. Each way that is found makes the harness harder to get past.

## 6 Errors: finding them, correcting them and following them

### 6.1 What happens to an error

1. **It is reported with evidence:** a counterexample checked in Lean, a calculation that has been run again, or a written argument.
2. **Independent reviewers confirm or refute it.**
3. **It is published beside the original claim.** The paper’s own words are never altered, so readers can see what was wrong.
4. **A corrected statement is placed next to it.** This may be a repaired proof, a recalculated number or a narrower claim that is true. It is checked like any other claim. It is a complete statement with its own limits. A warning beside the old wording would not be enough: a model trained on a false claim with a warning beside it [comes to believe the claim](https://arxiv.org/abs/2605.13829) almost as readily as if there had been no warning. If nobody has found a correction, the original is marked as unsupported and repairing it becomes open work.
5. **The authors are told,** and their reply is recorded.
6. **The error is followed.** Every result on the map that relied on the faulty version is found and checked again.

Atlas does not wait for the authors. They may disagree, may not reply or may no longer be working. Whether a correction stands depends on the evidence for it, and the authors’ evidence is tested like anyone else’s, at any time. Atlas cannot change the published paper. It changes what people and their assistants are told when they look that paper up.

### 6.2 One false step in 18 texts

A [2021 paper on machine learning](https://atlas.xeroth.ai/papers/2102.08850) states that if a smooth function spreads probability over a whole space without leaving any part empty, it can never send two different inputs to the same output. This is false. The complex exponential function meets the printed conditions and sends both 0 and 2πi to 1. Atlas checked this counterexample in Lean.

Atlas then [traced where the step had been used](https://atlas.xeroth.ai/missions/urn%3Axeroth-atlas%3Aquestion%3Af4fae21a-966d-83fc-aa7d-4cc45bfa14f1). It found 18 texts, including the original paper and a doctoral thesis, and gave a verdict on each. Some results survive. The main theorems of the original paper are proved in another way that does not use the step. Others fail as printed, including a [2023 theorem](https://arxiv.org/abs/2303.09166) about recovering what two kinds of data, such as images and text, have in common. It fails when they share two or more quantities. The record also gives conditions under which the step does hold, so later authors can use it safely.

### 6.3 An error in print, and a different one in software

A [widely used statistical method](https://atlas.xeroth.ai/papers/1905.03222) gives ranges meant to contain a new measurement 90% of the time, or whatever level the user chooses. One version of it, as printed, can give ranges that are too narrow. With 20 calibration measurements and a 90% target, the printed rule can be right as little as 81% of the time. A small change to the rule restores the promise.

Atlas [looked at the software](https://atlas.xeroth.ai/missions/urn%3Axeroth-atlas%3Aquestion%3Ae40f55b5-002c-8ebd-a26d-248a74069666) as well. The printed error had not been copied into it. The authors’ own code uses the corrected rule except when the sample is very small, and the MAPIE library uses the corrected rule or a more cautious one. NeuralProphet 0.9.0, a forecasting library, has a different fault. It swaps the corrections for the two ends of the range. In a simple constructed example its ranges never contain the new measurement, however large the sample.

### 6.4 A check that cannot fail

The [first version](https://arxiv.org/abs/2611.34924v1) of a 2026 proposal for a quantum theory of gravity reported that it agreed with a known result about black holes, a coefficient of 106/45. The paper worked out an intermediate number from that coefficient and then converted the number back. [We ran the same algebra with other starting values](https://open.xeroth.ai/research/built-to-pass-goodharts-law-llm-science/). Starting from 0 it returns 0, and starting from 1 it returns 1. The agreement would have appeared whatever the coefficient was, so it could not test the part of the theory that produced the intermediate number.

A check counts as evidence only if it could have come out the other way. This is why reviewers change the inputs of a program, and why they reject any completion test that can be passed without learning anything.

## 7 How the map leads to discoveries

### 7.1 Where new questions come from

The map shows where knowledge stops, and each kind of stopping point raises a question.

| What the map shows | The question it raises | An answer on Atlas |
| --- | --- | --- |
| A result fails, and others rest on it | Which of them still hold? | The 18 texts in section 6.2 |
| A published rule is wrong | Has it reached the software people use? | The prediction ranges in section 6.3 |
| A result needs a condition that is never met exactly | How much error does a small departure cause? | [In optics](https://atlas.xeroth.ai/missions/urn%3Axeroth-atlas%3Aquestion%3A2711cbfc-7d8c-57c1-b7e2-316dc8513141), a way of recovering a reference image assumes that the gain is exactly the same at every pixel. If the gain varies by up to a fraction ε either way, the recovered image is off by at most 2ε/(1+ε), and no smaller limit is possible |
| A theorem is false as stated | What is the strongest true version? | [In reinforcement learning](https://atlas.xeroth.ai/missions/urn%3Axeroth-atlas%3Aquestion%3A41e6282e-742d-8434-aa97-95b9d2dd9bcd), a theorem limits how sharply a policy must change when it is carried over to a simplified model. The correct limit is larger by a factor of 2 − 2/m, where m is the number of actions, and no smaller factor works in general |

### 7.2 Missions

A mission turns one of these questions into work that others can join. It states the question precisely, sets out what is already known, records the search for earlier work and divides the question into milestones. Each milestone says in advance what evidence would complete it. Many people can work on a mission at the same time.

Both answers count. A disproof, a counterexample or a contrary measurement completes a milestone in the same way as a proof. When a mission is resolved, Atlas looks for the questions that the answer opens up.

### 7.3 Nothing has to be solved today

Most attempts at open questions fail. On Atlas a failed attempt leaves a record of what was tried and what stopped it, so nobody pays for the same failure twice.

The question then waits. The missing definition may be written, the measurement may be made, a stronger model may arrive, or someone may see a different way in. A long proof can be divided into smaller statements, each fixed word for word. One can be proved now and another years later, by different people’s assistants, and they will still fit together.

## 8 People and AI together

### 8.1 What each one contributes

A language model is stateless. It remembers nothing once a session ends. The harness is built around that. Each session begins from the map, does one task and leaves something that can be checked. The assistant’s reasoning, its confidence and its unfinished ideas are discarded. A new session has no attachment to the last one’s answer, which is why Atlas uses new sessions to check work.

A person is not stateless. They carry a hunch that two results are related, a reason for caring about a question, and the memory of an attempt that failed for a reason that may no longer hold. None of these can be checked yet, so none of them survives an assistant’s session. The person keeps them, and comes back with them months or years later.

The person chooses the question and the direction. The assistant does the reading, proving and calculating. The map holds what has been established.

### 8.2 Credit and accountability

AI does work that people can barely understand, or cannot understand at all. People take the credit for it and are accountable for it. That is reasonable only if what they sign can be checked by someone else.

On Atlas the researcher signs a statement, the check it passed and the result. They do not need to know Lean, to program or to fill in forms. They ask their assistant in ordinary words: “read this paper into Atlas”, “what rests on this result?”, “find me an open question about radar”. If the result is later found to be wrong, the record shows how it was checked and by which model, and the correction appears beside it.

### 8.3 The route to superintelligence

We believe that pairing people with AI through a shared, checked record is the route to artificial superintelligence, meaning systems that can do more than the best human minds in every field.

One model in one session can work only on what it can hold at once, and it loses that when the session ends. Atlas connects many sessions, many models and many people through results that have been checked. Each new session can start from everything the others have established. That grows with every accepted result, and none of it is lost when a model is replaced.

## 9 An open ecosystem

### 9.1 Who does what

| Who | What they do |
| --- | --- |
| Researchers | Choose questions, direct their assistants, submit work and answer for it. No institution or qualification is needed |
| Assistants | Read, connect, prove, calculate, and look for faults in each other’s work. Each researcher uses their own, so capacity grows with the number of people taking part |
| Reviewers | Make the judgements that no program can make. Their identity is verified, and they qualify in a field by finding known faults |
| Developers | Improve the open code and the instructions given to assistants |
| Xeroth | Runs the service, opens statements for proof, approves missions and maintains the harness |

Each accepted contribution is recorded under the contributor’s name and can be marked by a research certificate that points to the public record. Certificates are given for accepted results only, and carry no promise of value. The [certificate guide](certificates.md) says what is active.

### 9.2 What is open and what is kept back

Everything that lets an outsider check Atlas’s work is open. A few things are kept back because knowing them would let someone cheat the checks.

| Open | Kept back |
| --- | --- |
| Claims, proofs, programs, receipts and corrections | Which items are planted faults |
| Both proof checkers, the quotation checker and the environment that runs programs | Who will be drawn to review, until the review is finished |
| The website, the review process and the instructions for each task | The thresholds that detect people approving each other’s work |
| The rules for credit | Work not yet accepted, personal details and security keys |
| The code, under the Apache 2.0 licence, and the records, under CC BY 4.0 | Xeroth’s own research tools, whose output goes through the same public checks as everyone else’s |

Anyone can copy the record, run it elsewhere or build on it with any assistant. If Xeroth stopped, the accepted work would remain usable.

## 10 Limits

**Some judgements cannot be made by a program.** Does a formal statement mean what the paper means? Does one result rest on another? Is a result new? Atlas has independent readers make these judgements, measures how often such readers are wrong and records who judged. The judgements stay labelled as judgements.

**Claims about nature need measurement, and Atlas has no laboratory.** It can compare a claim with published data, run an analysis again, or say exactly which measurement would decide the question. Until someone makes that measurement the claim stays open.

**Proof checkers can be faulty.** In July 2026 a false proof [was accepted by Lean and by an independent checker](https://leodemoura.github.io/blog/2026-8-1-postmortem-for-kernel-soundness-bug-14576/), because of two unrelated faults that have since been fixed. Requiring two separately built checkers lowers this risk and does not remove it.

**Readers can share mistakes.** Two assistants built on similar models may miss the same fault. Atlas records which models were used, so that agreement between them can be weighed. While reviewers are being recruited, some decisions, including some on the results in this paper, have been made by the founding referee’s own assistants. The record says so in each case.

## 11 How to tell whether Atlas works

The design makes claims that can be tested. These are the tests, and the results that would show each claim to be wrong.

| Claim | Test | It is wrong if |
| --- | --- | --- |
| The harness makes assistants more trustworthy | The same assistant does the same tasks with and without it, and independent experts judge every result | Accepted results are wrong as often with the harness as without it |
| Atlas overcomes trained performance | Tasks with a hidden shortcut are given with and without the harness | Results obtained by the shortcut are accepted as often with the harness as without it |
| Slop is caught | Known slop is handed in, mixed with sound work | Atlas accepts as much slop, or returns as much sound work, as a single assistant asked to judge the same pile |
| Setting assistants against each other finds more faults | The same planted faults go to one assistant working alone and to Atlas’s reviewers | The reviewers find no more of the planted faults, or report more faults that are not there |
| The map makes assistants better at science | The same assistant works on the same papers with and without the map | It finds no more real errors or real connections with the map |
| Corrections on Atlas stop errors spreading | Assistants are asked to build on papers with confirmed errors, with and without Atlas | They use the faulty result as often with Atlas as without it |
| Missions produce new science | Experts who took no part judge the results for truth and compare them with the literature | Most of the results are wrong, or were already known |

## 12 Taking part

- **Look up a paper you rely on.** [Browse the papers](https://atlas.xeroth.ai/papers) and see what has been found.
- **Connect your assistant.** Follow the [setup guide](https://atlas.xeroth.ai/assistants) and say “start”. It will choose an open task and show you a draft.
- **Join a mission.** [Open missions](https://atlas.xeroth.ai/missions) say what is known, what is missing and what would settle the question.
- **Report an error.** Every claim has a link for this. Give the evidence, and reviewers will test it.
- **Become a reviewer.** [Apply at the review desk](https://atlas.xeroth.ai/review-desk). It is free.

The [researcher guide](researchers.md) works through one claim from start to finish. The [specification](specification.md) gives the full rules.

## Sources

1. J. L. Ortega and L. Delgado-Quirós, [How do journals deal with problematic articles](https://revista.profesionaldelainformacion.com/index.php/EPI/article/view/87096), *Profesional de la Información*, 2023.
2. T.-K. Hsiao and J. Schneider, [Continued use of retracted papers](https://pmc.ncbi.nlm.nih.gov/articles/PMC9520488/), *Quantitative Science Studies*, 2021.
3. G. Wallington, [LLM-written Lean proofs: the known failure modes, tested against the Riemann Hypothesis proof](https://open.xeroth.ai/research/llm-written-lean-proofs-riemann-hypothesis/), 2026.
4. Lean and Mathlib communities, [joint statement on the Riemann Hypothesis proof](https://leanprover-community.github.io/blog/posts/riemann-hypothesis/), 2026.
5. M. Ríos-García and others, [AI scientists produce results without reasoning scientifically](https://arxiv.org/abs/2604.18805), 2026.
6. P. S. Prasad and others, [BaitBench: measuring agent reward hacking with optional shortcuts planted in ML tasks](https://aclanthology.org/2026.findings-emnlp.2477.pdf), 2026.
7. J. Wen and others, [Language models learn to mislead humans via RLHF](https://arxiv.org/abs/2409.12822), 2024.
8. E. Kim, A. Garg, K. Peng and N. Garg, [Correlated errors in large language models](https://icml.cc/virtual/2025/poster/44225), 2025.
9. J. Cui and others, [A generalization theory for JEPA-based world models](https://arxiv.org/abs/2606.27014v2), 2026.
10. T. Clark, P. N. Ciccarese and C. A. Goble, [Micropublications](https://arxiv.org/abs/1305.3506), 2013.
11. M. Bolan and others, [The Equational Theories Project](https://arxiv.org/abs/2512.07087), 2025.
12. K. Stechly, K. Valmeekam and S. Kambhampati, [On the self-verification limitations of large language models on reasoning and planning tasks](https://arxiv.org/abs/2402.08115), 2024.
13. A. Khan and others, [Debating with more persuasive LLMs leads to more truthful answers](https://arxiv.org/abs/2402.06782), 2024.
14. A. Agarwal, [Refute-or-Promote](https://arxiv.org/abs/2604.19049), 2026.
15. R. S. Zimmermann and others, [Contrastive learning inverts the data generating process](https://arxiv.org/abs/2102.08850v4), 2021.
16. I. Daunhawer and others, [Identifiability results for multimodal contrastive learning](https://arxiv.org/abs/2303.09166), 2023.
17. Y. Romano, E. Patterson and E. J. Candès, [Conformalized quantile regression](https://arxiv.org/abs/1905.03222), 2019.
18. V. Chandrasekaran, [An algebraic quantization of gravity from the null cone, version 1](https://arxiv.org/abs/2611.34924v1), 2026.
19. G. Wallington, [Built to pass: Goodhart’s law in LLM-assisted science](https://open.xeroth.ai/research/built-to-pass-goodharts-law-llm-science/), 2026.
20. M. Hofer and S. Brasselet, [Manipulating the transmission matrix of scattering media](https://arxiv.org/abs/1904.10695), 2019.
21. C. Gelada and others, [DeepMDP: learning continuous latent space models for representation learning](https://arxiv.org/abs/1906.02736), 2019.
22. L. de Moura, [Postmortem for kernel soundness bug 14576](https://leodemoura.github.io/blog/2026-8-1-postmortem-for-kernel-soundness-bug-14576/), 2026.
23. OpenAI, [Mathematical manuscripts and release history](https://github.com/openai/math/blob/main/history.md), 2026.
24. K. Liang and others, [Machine bullshit: characterizing the emergent disregard for truth in large language models](https://arxiv.org/abs/2507.07484), 2025.
25. H. Onweller and others, [Cited but not verified: parsing and evaluating source attribution in LLM deep research agents](https://arxiv.org/abs/2605.06635), 2026.
26. H. Mayne and others, [Negation neglect: when models fail to learn negations in training](https://arxiv.org/abs/2605.13829), 2026.
27. M. Ozer and I. K. Nti, [Pressure, context, and machine self-control: a criminological test of reward hacking in generative AI models](https://arxiv.org/abs/2610.04793), 2026.
