# Public record format

The machine-readable contracts are in `schemas/`. The examples contain golden record bytes, their semantic revisions and separately hashed proof artifacts. A stable ID uses the type and a UUID. Imported identities use UUIDv5 with namespace UUIDv5(URL, "https://atlas.xeroth.ai/records") and the compact, UTF-8 JSON array of platform, full Mathlib revision and theorem UUID. Evidence adds the selected submission UUID and its accepted source digest.

Hash the UTF-8 JSON object containing schema_version, kind, id and content. Sort object keys by Unicode scalar value, retain array order, use compact separators and preserve Unicode. Exact noninteger mathematical quantities use strings. JSON duplicate keys, non-finite numbers, invalid Unicode and integers outside the interoperable range are rejected. The SHA-256 of the complete envelope, including its revision, identifies the stored bytes.

The public view joins the immutable record to its dated upstream observations, review, source correspondence, proof check, publication checkpoint and archive checkpoint. A consumed scientific dependency pins a revision and role. Superseding a premise qualifies the current dependent view. A replacement that consumes revalidated support has its own revision and reason. Historical bytes remain addressable.

A release names its parent publication, expected base revisions, exact envelope hashes and download-chunk hashes. Restore walks the parent chain to reconstruct heads, relations, aliases, decisions and observations. Each artifact declares its purpose, licence, byte length and SHA-256. The Formalpedia export file includes a provenance header. Its byte digest differs from the accepted solution digest when that header is present.

Dataset references may name an external archive, version, checksum, access conditions, subset and scientific use. Raw observations, training inputs, weights and numerical collections stay in their external archives.

The single-assessment desk and editor question decisions publish `editorially_reviewed`. A self-assessment publishes `self_reviewed`. Historical releases retain the review status originally declared, including `scientifically_reviewed`. The archived decision identifies the basis available at the time.

## Certificate acceptance manifests

A certificate-bearing publication commits the contribution identifier in its event. The release indexes a canonical UTF-8 acceptance manifest by its SHA-256 under `certificates/sha256/`. The manifest pins the exact result and decision revisions, claim text hash, source locators and versions, proof-file hashes, recorded formal environment, original referee commitments and acceptance time. A missing formal environment is encoded as null. It carries no inference about a proof toolchain. The independent public restore verifies these fields against the scientific records and rejects changed or omitted manifests. Earlier publications retain their original release format.

The current reader at `/api/v1/certificates/{contribution}/manifest.json` reconstructs the same bytes. The response supplies `X-Atlas-Sha256`. The owner's certificate page links both the manifest and its publication.
