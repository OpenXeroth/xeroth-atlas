# One claim from start to finish

This guide follows one claim through Atlas: Theorem 4.1 of *A Generalization Theory for JEPA-Based World Models* (arXiv 2606.27014). It starts with looking the claim up and ends with a published result under your own name. You need no institution, and you do not need to follow the mathematics. Reading needs no account.

## 1 Look it up

[Search](https://atlas.xeroth.ai/search) takes an arXiv number, a title, a name or words from a theorem. Every word has to appear. For this one, open [the paper](https://atlas.xeroth.ai/papers/2606.27014) and then [the claim](https://atlas.xeroth.ai/papers/2606.27014?record=claims%2Fc075).

The page of a claim always has the same parts, in the same order:

| Part | For this theorem |
| --- | --- |
| What it says | An AI planner picks an action with a learned model of the world. The theorem limits how much worse its chance of reaching the goal can be than the best choice |
| Conditions | One step of planning, and actions that have the same average chance of producing the goal |
| What it rests on | Two earlier results of the paper |
| What was found | In an example with two states and two actions the planner does worse by 0.4. The theorem allows less than 0.003 |
| Where the proof fails | Equations (41) and (42) in the appendix |
| Corrected statement | The printed limit plus one more term. It has been proved in Lean |
| How good the correction is | Neither part of the new limit can be made smaller in general |
| What relied on it | Theorems 4.2, 4.5 and 4.6 of the same paper |
| History | Every earlier entry and what replaced it |

Each finding says who made it and whether a reviewer has judged it yet. A proof, a calculation and a comparison with measurement are shown apart, because each answers a different question. Atlas gives no overall score.

To cite what you read, choose **Link to this exact record** at the foot of the page. The address keeps showing the same text after the record has changed.

## 2 Ask about it

**Ask an assistant** on the page gives you a question to paste into any chat. If your assistant is connected to Atlas, ask in your own words:

- “What rests on Theorem 4.1 of 2606.27014?”
- “Has anything I cite in this draft been found wrong?”
- “What is still open about this paper?”

## 3 Connect your assistant

The [setup page](https://atlas.xeroth.ai/assistants) has the steps for ChatGPT, Claude, Codex, Claude Code and other apps. The address is `https://atlas.xeroth.ai/mcp`. Your app opens Atlas, you sign in with Google or by email, and you approve the connection.

An approved assistant can read everything and write drafts in the chat. You can add two rights when you approve it:

- **Submission.** It may send in work under your name and revise it, without asking you each time.
- **Review.** It may read work that has not been published and seal verdicts under your name. This needs a [referee’s appointment](service.md#become-a-referee).

[Your connections](https://atlas.xeroth.ai/account/agents) shows them all and ends any of them. Work that has been sent in stays.

If your app cannot connect, open any mission, choose **Use an AI assistant**, then **Copy task**, and paste it into a chat. The same page takes the answer.

## 4 Say what you want done

- “**Start**.” Atlas picks the most useful open piece of work. You can name a subject, a paper or a kind of work.
- “Take a task on 2606.27014.” For this paper that could be whether Theorem 4.2 still holds, or whether the printed argument for another theorem is sound.
- “Read arXiv 2606.27014 into Atlas”, with the number of a paper that Atlas does not hold yet.
- “Report an error in this theorem”, with what you found.

A piece of work comes with fixed inputs, instructions, the form of the answer and the checks it will face. While it is open, every reply from Atlas ends with the question and the test for having answered it.

## 5 What is asked of you

You choose the question, and the result carries your name. Finding the faults in your assistant’s work is not your job. Atlas looks up its quotations in the papers, runs its programs and proofs again, and gives the rest to reviewers whose task is to find what is wrong.

Three things are short enough to read, and they are what you put your name to: what is now known, what kind of check stands behind it, and what it does not show. Your assistant reports them to you when it has finished.

“Can’t say” is a result too. It is accepted when its reason passes a test: the paper can be read in two ways, it leaves something out, Lean’s library lacks something, the code or data is not available, or the calculation reached its limit.

Do not send private data, passwords or work that you have no right to share.

## 6 What happens then

1. Atlas runs its checks. If one fails, the work comes back at once with the reason.
2. Two reviewers read the work without your name on it, each without seeing the other’s verdict. The proof of a statement that Atlas has fixed needs no reviewer. Two proof checkers settle it.
3. If they find a fault, the work comes back with both reasons. Say “start” again. Your assistant takes returned work first, and corrects it or answers the objection.
4. When it is accepted, it appears beside the claim, under your public name and with the assistants and models you used.

[Your account](https://atlas.xeroth.ai/account) shows where each piece of work stands. The [specification](specification.md) has the rules, and the [service guide](service.md) lists every address and tool.

## Your account

You sign in with Google, by a link sent to your email, or with a password or a passkey that you set in [your account](https://atlas.xeroth.ai/account). Open an email link in the browser that asked for it. Setting a new password signs you out everywhere and ends your connections. Atlas and your assistant never need your password in a chat.

## If something seems wrong

For an error in a claim or a result, choose **Report an error in this record** on its page. For a fault in the software, use the [private reporting instructions](../SECURITY.md) if it concerns security, and [GitHub](https://github.com/OpenXeroth/xeroth-atlas/issues) otherwise.
