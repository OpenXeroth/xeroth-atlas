# Research certificates

Atlas records one entitlement for a distinct accepted contribution. The public register links the result, revision, sealed review commitments and scientific acceptance manifest. A contributor can work and receive credit before connecting a wallet.

Open your contribution desk and select the entitlement to claim. Prove control of the receiving wallet, complete the required declaration (legal name, date of birth and country) and sign the claim for the named network, contract, contribution and revision. At the claim Atlas checks your name and date of birth against the UK Sanctions List, your wallet against the sanctioned digital currency addresses on the US OFAC list, and your declared country and network location against the territories Xeroth refuses by policy: Russia, Iran, North Korea, Syria, Cuba and the occupied areas of Ukraine. Your date of birth is kept private. A held or cancelled claim stays out of the mint queue, and a held claim is sent to the operator for review. A successful mint delivers the certificate directly to the claimant. The public register shows its finalized transaction. Later transfers are recorded on Base.

The private owner installation uses Base Sepolia and controlled screening data. Its recorder and relayer are separate Cloud Run jobs with separate non-exportable signing keys. Production mainnet issuance awaits owner acceptance and live screening.

The former fungible payment desk at atlas-sepolia.xeroth.ai is closed. Its historical Base Sepolia contract is `0xC852A8a31b817F738824e6cc8265Bae1CD4bF64D`. Its Durable Object retains the old financial records. The operator can read claim fingerprints, units, statuses and transaction hashes with an authenticated GET to `/internal/legacy-payment-history`. The response contains private operational history and belongs in restricted storage.

The [retired contract source](https://github.com/OpenXeroth/xeroth-atlas/blob/6ed77ee62333eb14a16aeb6fad86ba281c533bdb/contracts/XerothToken.sol) and payment implementation remain available at the same Git revision. The reconciliation covered nine contract events and found zero open test obligations.
