# Research certificates

**Status, 30 December 2026.** Live issuance and payments are off. Free referee verification conveys no financial rights. This document describes the certificate design and isolated tests.

## What earns one

Every accepted contribution earns one certificate, wherever its author lives, and no wallet is needed to do the work. Nothing is given for effort, length or time.

- **One for each distinct result.** A shared result credits everybody whose accepted part it holds. The first accepted evidence for a step of a mission earns the certificate for that step.
- **A review earns one whichever way it goes.** One that passes a planted fault earns none.
- **“Can’t say” earns one** when its reason has passed its test and a wrong result could have got through the checks. For a proof that Lean checks it earns none, because a false proof cannot pass.
- **A lemma earns one** only when it stands in a plan that was approved before the work.
- **Code earns one** when the merged change that closes a labelled issue has gone live, and so do a merged guide, a maintainer’s review of somebody else’s change and a security report that was confirmed and fixed.
- **Proposing a paper earns none.** It is a suggestion.

## What happens when something is found later

A certificate that has been issued cannot be taken back, so acceptance has to be right the first time. A wrong record is corrected, and the original stays beside the correction. Whoever finds the fault earns a certificate for the challenge. An account that cheated loses the right to claim certificates and every review role for good, and its other accepted work is reviewed again. Reviewers who let it through lose their review roles.

Xeroth never holds a certificate for anybody, never sells one and runs no exchange. The owner’s taxes are the owner’s affair. The [regulatory position](regulatory-position.md) gives the reasons, and lists what a certificate must never promise.

## How one is claimed

Atlas records one entitlement for a distinct accepted contribution. The public register links the result, revision, sealed review commitments and scientific acceptance manifest. A contributor can work and receive credit before connecting a wallet.

Open your contribution desk and select the entitlement to claim. Prove control of the receiving wallet, complete the required declaration (legal name, date of birth and country) and sign the claim for the named network, contract, contribution and revision. At the claim Atlas checks your name and date of birth against the UK Sanctions List, your wallet against the sanctioned digital currency addresses on the US OFAC list, and your declared region and network location against the occupied areas of Ukraine named in the UK Russia sanctions regulations. Your date of birth is kept private. A held or cancelled claim stays out of the mint queue, and a held claim is sent to the operator for review. A successful mint delivers the certificate directly to the claimant. The public register shows its finalized transaction. Later transfers are recorded on Base.

The recorder and the relayer are separate Cloud Run jobs, `atlas-certificate-recorder` and `atlas-certificate-relayer`, with separate non-exportable signing keys. They were rehearsed on the test network Base Sepolia with a separate copy of the site, which was removed at the end of December 2026. Their schedules, and that of `atlas-ofac-copy`, are paused while certificates are off. These jobs still name the removed copy and the test network. Switching certificates on needs settings of the live site first (network, contract, both signers, the identities of the three jobs, the operator's address and live identity checks, which also end the review mode in use now), then the same network, RPC address and contract, signing keys that hold their roles on that contract, and https://atlas.xeroth.ai in the two ledger jobs. Each keeps its role and its journal bucket. The `atlas-ofac-copy` job needs only the address. Those steps are to be written and tested when the owner decides to switch certificates on. A signed claim stays open for 7 days. Within that time the recorder writes the accepted contribution to Base, ahead of unclaimed contributions, and the relayer then mints the claim. A claim that lapses is owed again and can be prepared anew. Production mainnet issuance awaits owner acceptance and live screening.

The retired [XerothToken contract source](https://github.com/OpenXeroth/xeroth-atlas/blob/6ed77ee62333eb14a16aeb6fad86ba281c533bdb/contracts/XerothToken.sol) and its payment implementation remain available at Git revision 6ed77ee. The reconciliation covered nine contract events and found zero open test obligations.
