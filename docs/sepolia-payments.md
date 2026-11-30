# Xeroth research payments on Base Sepolia

[Open the testnet research payments desk](https://xeroth-atlas-sepolia.graham-8a8.workers.dev/finance). This Atlas has its own accounts, ledger, research database, and archive. Its contracts run on chain 84532. All balances are test assets.

## Verified public exercise

A wallet-free reader earned 1 Xeroth, sold 0.8 for 0.50 test USDC and saw approximately £0.38 at the recorded rate of 0.76575 GBP per USDC. The buyer had deposited 1.25 test USDC. After the sponsored withdrawal, the researcher retained 0.2 Xeroth in Atlas. The buyer held 0.8 Xeroth and 0.75 test USDC reserved for the remaining bid. Atlas marked the withdrawal paid and both vault balances reconciled to every user's available, reserved and pending balances. The buyer's deposit and operator transactions in this exercise used the faucet-funded test signer. The recipient was a separate wallet. [Public payment receipt](https://xeroth-atlas-sepolia.graham-8a8.workers.dev/finance/receipt).

To verify this record without a wallet or credentials, run `node finance/verify-journey.mjs finance/sepolia-receipt.json` from `site/`. It checks the checked-in contract source against the genesis transaction, the finalized events against the actual token transfers, and the recipient and vault balances at the withdrawal block. The record includes the trade-time GBP observation recorded by Atlas. The blockchain records the vault transactions. The sale between Atlas accounts appears in the private Atlas statement.

The integrated account exercise repeated the wallet-free reader award, sale and sponsored withdrawal on the custom Sepolia domain. The GBP estimate used 0.76765 GBP per test USDC. An older bid at the same price filled the sale. The new buyer retained its full 1.25 test USDC reservation. The researcher retained 0.2 Xeroth and the separate recipient wallet gained 0.50 test USDC in block 65632707. The operator paid 0.000000542618114066 test ETH for that withdrawal, including the L1 fee. Verify the award batch, deposit intent, withdrawal ID, transfers and vault balances with `node finance/verify-journey.mjs finance/sepolia-account-receipt.json`. [Integrated payment receipt](https://atlas-sepolia.xeroth.ai/finance/receipt/integrated).

## Using the desk

1. Enter a research name, select **Create a testnet Atlas account**, save the private research submission key, and select **Create passkey**. Save the one-time recovery code privately. A contributor with an existing testnet research account can enrol through an invitation from the operator after establishing ownership. Research tools can submit work with the research key. Financial actions require the owner's passkey.
2. Choose a display currency under **Your balances**. A commissioned assignment names the work and the Xeroth offered. The operator approves accepted evidence and backs the award from the treasury. The earned balance becomes available after Base finalizes the transaction. You can earn and sell with no wallet.
3. A buyer with Base Sepolia test USDC connects a wallet, enters the deposit amount, approves the allowance and makes the deposit. After finality, **Check deposit finality** credits the account. The buyer enters the quantity and maximum price per Xeroth. Atlas locks enough USDC to cover the entire bid. Cancellation or expiry returns the unused amount.
4. The researcher enters a quantity, selects **Preview sale**, checks proceeds and any unsold quantity, then confirms. An expired quote or changed order requires a fresh preview. The highest funded price wins, followed by the earliest bid at that price. A fill updates both owners' balances atomically. The sale needs no wallet signature or network gas. **Download statement** includes the original test USDC amounts and trade-time currency observation.
5. To withdraw, confirm your passkey, prove the destination by signing an off-chain message for Base Sepolia, choose USDC or Xeroth, and request a sponsored withdrawal. The operator submits it to Base and the desk records the finalized receipt. The pilot sponsors one request per account per seven days. Changing a previously linked destination or recovering a passkey introduces a 48-hour hold. A GBP estimate is an indicative conversion of USDC. The wallet receives the requested token.

Use **Sign out of the testnet desk** on shared devices. This invalidates the current financial session on the server and clears both browser desk cookies. The saved research key remains usable for its owner's research tools. Replacing a passkey invalidates earlier financial sessions. Disabling a contributor account in the research desk blocks financial sign-in and authenticated account operations. Existing pending vault instructions are a separate operator responsibility.

## Deployed contracts

| Item | Public address |
| --- | --- |
| Restricted treasury and eight-decimal test Xeroth | [0x738097d232925b190e7dA2B0C1bb6B1717a5bFD8](https://sepolia.basescan.org/address/0x738097d232925b190e7dA2B0C1bb6B1717a5bFD8) |
| Earned Xeroth vault | [0x9DA328cD1ED2C1C52Db373573eA3b3a6D93F072a](https://sepolia.basescan.org/address/0x9DA328cD1ED2C1C52Db373573eA3b3a6D93F072a) |
| USDC settlement vault | [0x1a7b61B6fE16951FC0001BA33348dD6B042C74B6](https://sepolia.basescan.org/address/0x1a7b61B6fE16951FC0001BA33348dD6B042C74B6) |
| Circle six-decimal test USDC | [0x036CbD53842c5426634e7929541eC2318f3dCF7e](https://sepolia.basescan.org/address/0x036CbD53842c5426634e7929541eC2318f3dCF7e) |

The genesis transaction put 100,000,000 tXEROTH in the restricted treasury. Annual release periods start 30 November at 00:00 UTC. Each of five anniversaries permits one 2% increase in then-opening supply, paid to the treasury. Award releases also consume the five-year core and common reserve. Funded bids use test USDC deposited by the buyer, independently of the treasury. [Genesis receipt](https://sepolia.basescan.org/tx/0xb89dbfdde3a2f0d5ed8b1365451d46cc5595eb96f2d448432f9d7ef154f27a68).

## Operator workflow

The testnet Worker validates a receipt's chain, contract, event, canonical block and finality before crediting a deposit, releasing an award or marking a withdrawal paid. The financial ledger lives in a single SQLite-backed Durable Object. Transaction signatures are produced separately from the Worker. Vault liabilities are the sum of available, reserved and pending balances.

The private operator routes accept JSON via POST under `/api/v1/finance/operator/` with the scoped bearer credential. For this pilot, the operator commissions work and can run settlement on demand or through the scheduled test signer described in the [account runbook](sepolia-accounts.md).

| Endpoint | Inputs | Effect |
| --- | --- | --- |
| `offer` | unique slot, owner, target, revision, role, units | Reserves release capacity for that contributor's assignment before the work. The amount is a positive string in units of 0.00000001 Xeroth. |
| `commission` | draft, slot, role | Binds the open assignment to the matching contributor's submitted evidence. |
| `approve` | draft, role | A reader or mission contributor needs an accepted version assessed by a distinct desk account. A commissioned referee earns for their approved assessment of the specified version, including an adverse assessment. |
| `pending` | empty object | Lists approved awards awaiting backing and pending withdrawals awaiting settlement. |

A referee commission names the referee's account. The reader and two referee slots for a draft must use distinct accounts. A second referee offer records `reviewReason` as `consequential`, `disagreement`, or `sample`. The research operator decides whether a report meets the agreed standard. An external design commission requires a mission proposal, and a milestone submission must identify its milestone.

From `site/`, run `node finance/settle.mjs` with the dedicated test operator credentials in `~/.config/xeroth-atlas/sepolia/`. Repeat after finality if a transaction is pending. Run one signing process at a time. The command journals signed transactions before broadcast and compares vault balances against liabilities when the queue empties. Direct token transfers to vault addresses do not credit a buyer. Investigate any balance discrepancy before further payments.

## Deploy and maintain the public pilot

Use Node 22.13 or newer with built-in SQLite, the locked packages in `site/package-lock.json` and the Xeroth Cloudflare account. Run `npm ci` in `site/`. The checked-in `wrangler.sepolia.json` identifies the existing test D1 database, two R2 buckets, the ledger Durable Object namespace migration and the three deployed Xeroth contracts. With the existing deployment, preserve these bindings. Deploy application changes from `site/` with `./node_modules/.bin/wrangler deploy --config wrangler.sepolia.json --var "SOFTWARE_COMMIT:$(git rev-parse HEAD)"`. Verify `/api/v1/finance/status`, the public receipt and a disposable account through `node finance/check-onboarding.mjs --public`.

For a fresh isolated Sepolia installation:

1. Create a separate Worker name, D1 and R2 resources. Use a new Durable Object namespace. Supply those bindings to a separate Wrangler config. The checked-in config addresses the running pilot. Apply the desk, public and library schemas. To seed the two public examples on a new empty D1, use `scripts/install_example.py --remote --config <absolute-path-to-new-config>`.
2. Generate a dedicated test EVM key locally. The deployment command reads a mode-0600 `operator.json` with integer `chainId` 84532 and a hex `privateKey` in the operator's private configuration directory. Keep the directory mode 0700. Fund the public address with Base Sepolia test ETH. A test buyer needs Circle Base Sepolia USDC and test ETH for its deposit. Each installation needs a separate private state directory or OS profile to keep its manifests and signing journals distinct.
3. Run `node finance/deploy.mjs` from `site/` once. It checks chain identity and the canonical test USDC address, and writes `deployment.json`. Reuse this manifest on restart. Bind its token, awards and cash addresses to the new config. Generate a separate random operator API credential, store it privately as `finance-operator`, and supply the same value to Wrangler's `secret put FINANCE_OPERATOR --config <config>` via stdin. The signing key stays on the operator machine.
4. Deploy and verify the chain ID, addresses and genesis receipt against the manifest. The account exercise, settlement command and independent verifier target the documented pilot host and chain. Review these destinations before reusing them for a separate installation. Start with a small backed award and funded bid. Check both vaults before opening the new desk.

**Failed or delayed settlement.** Retain the payment ID, manifest, private pending transaction file and signer nonce. Compare the chain receipt with the instruction and the ledger. Re-run the same settlement command after finality. A revert, unknown nonce, unexpected vault difference, or lost journal needs operator reconciliation before another signature. Keep recoverable, private copies of the signer, its journals, the research database and ledger. The pilot has no verified cross-store disaster restore or signer replacement procedure. A Worker rollback must preserve storage and the existing contract bindings. Never use chain balances alone to reconstruct individual accounts.

## Reproduce the exercise

Use a clean checkout, a recent Node version with `node:sqlite`, Python with the repository dependencies, and Chromium or Chrome. Set `CHROME_PATH` if Chrome is outside the default macOS location. All commands below run inside `site/`.

1. Run `npm ci` and `npm test`.
2. In a second terminal run `./node_modules/.bin/anvil --chain-id 84532 --host 127.0.0.1 --port 18545`.
3. Run `node finance/local-fixture.mjs` to create disposable contracts, credentials and local Wrangler variables. It refuses to overwrite existing credentials. Only the loopback fixture installs substitute USDC.
4. From `site/` run `python ../scripts/install_example.py --config "$PWD/wrangler.sepolia.json"` against a fresh local database, then `./node_modules/.bin/wrangler dev --config wrangler.sepolia.json --port 8893`.
5. In another terminal inside `site/`, run `node finance/check-onboarding.mjs`, `node finance/check-wallet-ui.mjs`, and `node finance/rehearse.mjs --local`. The runner creates the research accounts, submits evidence, exercises the buyer and researcher flows, and checks the recipient's USDC balance and both vaults. The sanitized result is in `.generated/sepolia-rehearsal/verified-journey.json`.
6. For the configured public staging installation, `node finance/rehearse.mjs` uses the test operator's existing credentials and persists progress in its private configuration directory. It waits for the public finalized block. Keep the private journey state and signed transactions out of source control.

## Limits of this pilot

The exercise uses synthetic evidence, a test buyer and a separate reviewer account controlled by the same runner. It verifies the payment path. Judging researchers' scientific independence and the quality of submissions still belongs to the research process. The test runner uses a virtual passkey and a test signing wallet. A human can enrol a device passkey on the public site.

The operator controls award approval and both test vaults with a single test signing key. The test signer holds test ETH for gas. This deployment exercises the initial five-year schedule. Mainnet custody, signer separation, longer schedules, disaster recovery and production-scale settlement remain outside this deployment.

The [Atlas account integration plan](account-integration.md) describes Google sign-in, email and password recovery, migrating existing owner IDs, multi-device wallet connections, permissions and acceptance tests.
