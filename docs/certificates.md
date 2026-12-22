# Research certificates

**Preview status, 22 December 2026.** Live issuance and payments are off. Free referee verification conveys no financial rights. This document describes the certificate design and isolated tests.

Atlas records one entitlement for a distinct accepted contribution. The public register links the result, revision, sealed review commitments and scientific acceptance manifest. A contributor can work and receive credit before connecting a wallet.

Open your contribution desk and select the entitlement to claim. Prove control of the receiving wallet, complete the required declaration (legal name, date of birth and country) and sign the claim for the named network, contract, contribution and revision. At the claim Atlas checks your name and date of birth against the UK Sanctions List, your wallet against the sanctioned digital currency addresses on the US OFAC list, and your declared region and network location against the occupied areas of Ukraine named in the UK Russia sanctions regulations. Your date of birth is kept private. A held or cancelled claim stays out of the mint queue, and a held claim is sent to the operator for review. A successful mint delivers the certificate directly to the claimant. The public register shows its finalized transaction. Later transfers are recorded on Base.

The preview installation uses Base Sepolia. Its recorder and relayer are separate Cloud Run jobs with separate non-exportable signing keys. A signed claim stays open for 7 days. Within that time the recorder writes the accepted contribution to Base, ahead of unclaimed contributions, and the relayer then mints the claim. A claim that lapses is owed again and can be prepared anew. Production mainnet issuance awaits owner acceptance and live screening.

The retired [XerothToken contract source](https://github.com/OpenXeroth/xeroth-atlas/blob/6ed77ee62333eb14a16aeb6fad86ba281c533bdb/contracts/XerothToken.sol) and its payment implementation remain available at Git revision 6ed77ee. The reconciliation covered nine contract events and found zero open test obligations.
