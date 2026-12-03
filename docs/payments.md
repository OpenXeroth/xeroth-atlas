# Paying researchers in Xeroth

This documents the test deployment on Base Sepolia as it runs on `main`. The [specification](specification.md) replaces paying researchers in this fungible token with research certificates, for the reasons in [the regulatory position](regulatory-position.md).

Xeroth AI Limited posts paid research tasks in Atlas. A researcher takes one on, does the work and submits it. When Xeroth accepts it, the agreed number of Xeroth tokens is sent from Xeroth's treasury straight to the researcher's own wallet. Atlas holds no tokens or money for anyone and matches no trades. The token contract is the record of every commitment and payment.

The public test runs on Base Sepolia at [atlas-sepolia.xeroth.ai/account](https://atlas-sepolia.xeroth.ai/account). Test tokens have no value.

## The researcher's journey

1. Create an Atlas account with Google, email or a passkey.
2. Save a payment declaration once: legal name, country of residence, countries where the work will be done. Atlas checks the name against the UK Sanctions List and checks the countries are supported (`SUPPORTED_COUNTRIES`, the United Kingdom only at launch). A possible name match holds the account for review; no documents are asked for in the ordinary case.
3. Connect the wallet to be paid in. The wallet signs a message naming the site, network and address. This costs nothing and grants no spending permission. Binding or changing the wallet needs a passkey sign-in within the last five minutes.
4. Take on a paid task. The page shows the deliverable, acceptance standard, deadlines, dispute route, any separately paid cash component, and that there may be no buyer for the tokens. Atlas then commits the fee on-chain for that researcher; the page shows the commitment transaction.
5. Do the work, submit it through the contribution desk and attach the submission to the task, confirming the country where the work was done.
6. When Xeroth accepts the work, Atlas pays the fee to the wallet. Xeroth pays the network fee. The page shows the payment transaction, and **Download payment statement** lists every task and payment.

A researcher can give up a task before submitting. A task whose submission deadline passes without a submission lapses. Either way the commitment is cancelled and the place reopens. Changing wallet before a payment is sent changes where it goes; a payment already sent is not affected.

The unit of payment is one task, one researcher, paid once. Each mission milestone is a separate task with its own fee, and different researchers can take different milestones. A task can pay several researchers (`places`), each once.

## The token contract

[`contracts/XerothToken.sol`](../contracts/XerothToken.sol) is a standard ERC-20 named Xeroth with eight decimals. All 100,000,000 tokens are minted to the contract itself at deployment. Holders transfer freely with their own wallets.

| Role | Powers |
| --- | --- |
| Owner: the company multi-signature wallet | Replace the paying key (`setPayer`), set how much it may commit (`authorise`), propose and enact the next five-year schedule, cancel and pay commitments. Ownership moves only when the new owner accepts (`transferOwnership`, then `acceptOwnership`). |
| Payer: one operational key | `commitMany` within the authorised amount, `cancelMany`, `payMany`. It cannot change its own powers. |
| Anyone | `mintYear`, which mints 2% of the opening supply into the treasury at each anniversary, once per year and in order. |

Release limits follow "Xeroth Atlas and the Xeroth token". Each year of the first five has a core allowance of 361,000, 1,064,000, 3,524,500, 10,564,000 and 35,207,000 tokens. A shared reserve of 2,669,500 serves the whole block, with at most 1,000,000 extra drawn in any year. Unused core expires with its year. Cancelling a commitment frees its core for reuse that year, but a reserve draw stays spent. A commitment is charged to the year it is made and can be paid later without further charge. The next five-year block is proposed by the owner, becomes enactable seven days later and must be enacted before the current schedule ends. Without one, no new commitments can be made, while existing ones stay payable.

A stolen payer key could commit and pay at most the owner's current authorised amount plus fees already committed. The owner stops it with one `setPayer` transaction.

## Settlement

Settlement runs inside the Atlas Worker's Durable Object, triggered by its alarm whenever there is work: commitments for tasks taken on, payments for accepted work and cancellations. One transaction is in flight at a time, carrying up to 100 commitments or payments. The signed transaction is recorded before it is broadcast. If the broadcast response is lost, Atlas checks the network and rebroadcasts the same transaction; it never signs a second one for the same work. Before paying, it reads each commitment's state from the contract and rechecks the researcher's eligibility against the current sanctions list.

A task's status changes only when its transaction is final on Base and carries the expected events. Settlement stops and records the reason if a transaction reverts, lacks an expected event, its nonce is used by another transaction, the payer has a pending transaction Atlas did not send, or the network fee exceeds `MAX_FEE_WEI`. The Worker's daily schedule refreshes the sanctions list.

## Operating it

The operator routes take JSON over POST at `/api/v1/finance/operator/<route>` with `Authorization: Bearer <FINANCE_OPERATOR>`.

```sh
B=https://atlas-sepolia.xeroth.ai/api/v1/finance/operator
K=$(cat ~/.config/xeroth-atlas/sepolia/finance-operator)
post() { curl -s -X POST -H "authorization: Bearer $K" -H 'content-type: application/json' -d "$2" "$B/$1"; echo; }

# Post a paid task (units are hundred-millionths of a token; times are milliseconds since 1970).
post task '{"id":"review-1904-10695","role":"referee","target":"<record id>","revision":"<record revision>",
  "units":"500000000","places":1,"terms":{"deliverable":"…","standard":"…","dispute":"…",
  "submitBy":1798000000000,"reviewBy":1798500000000,"payBy":1798600000000}}'
post claims '{}'                                    # submissions waiting for a decision, and held payments
post approve '{"claim":"0x…"}'                      # pays the fee
post reject '{"claim":"0x…","reason":"…"}'          # cancels the commitment and reopens the place
post screening '{"owner":"<account id>","decision":"clear","note":"…"}'   # or "confirmed"
post settlement '{}'                                # status; add "resume":true after resolving a stop
post refresh-screening '{}'                         # reload the UK Sanctions List now
post close-task '{"task":"<task id>"}'
```

Roles are `reader`, `referee`, `second-referee` (with `reviewReason`), `design`, `milestone` (with `milestone`) and `publication` (with `study`, `doi` and `peerReviewed`). Approval keeps the research rules: the submission is the revision that was submitted for the task, referees review someone else's work and are different people, other roles need an accepted revision with an independent assessment, a design must be an external mission proposal, and a sampled second review needs its report on the pinned publication.

## Deploying

Run from `site/` after `npm ci`, with Node 22.13 or newer.

```sh
# Token contract and paying key. Reads ~/.config/xeroth-atlas/<network>/deployer.json
# ({"chainId":…,"privateKey":…}); creates payer.json there and writes token.json.
node finance/deploy.mjs --network base-sepolia
XEROTH_TICKER=… XEROTH_AUTHORISE=… XEROTH_PAYER_GAS=… node finance/deploy.mjs --network base --owner <company wallet>

# Give the Worker the paying key, then deploy it.
python3 -c "import json,os;print(json.load(open(os.path.expanduser('~/.config/xeroth-atlas/base-sepolia/payer.json')))['privateKey'],end='')" \
  | ./node_modules/.bin/wrangler secret put PAYER_KEY --config wrangler.sepolia.json
./node_modules/.bin/wrangler deploy --config wrangler.sepolia.json --var "SOFTWARE_COMMIT:$(git rev-parse HEAD)"
```

The Worker reads `CHAIN_ID`, `CHAIN_RPC`, `XEROTH_TOKEN`, `PAYER_ADDRESS` and `SUPPORTED_COUNTRIES` from its configuration, and the `PAYER_KEY` and `FINANCE_OPERATOR` secrets.

`node finance/rehearse.mjs` runs the whole journey against the public Sepolia site. It creates a new researcher in a browser, declares, connects a wallet, takes a task, submits work, and has a separate editor account assess and accept it. It then approves the task and checks that the tokens arrive in the researcher's wallet. Run `npm test` for the contract and payment tests; they use a local chain.
