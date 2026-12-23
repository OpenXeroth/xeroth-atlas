export const applicationSchema = `CREATE TABLE IF NOT EXISTS referee_applications(
  id TEXT PRIMARY KEY, applicant TEXT NOT NULL REFERENCES desk_accounts(id),
  profile TEXT NOT NULL, requested TEXT NOT NULL, verifier TEXT REFERENCES desk_accounts(id),
  decision TEXT CHECK(decision IN ('verified','declined','cancelled')), method TEXT, reason TEXT,
  decided TEXT, CHECK(verifier IS NULL OR verifier<>applicant))`;

// A waiver resolves an application without an identity verdict or verifier.
// This does not appoint a senior referee. The founding split exception is scoped to the original pair.
export const waiverMethod = "founding owner waiver 2026-12-22";
export const waiverNote = "The owner waived independent identity verification for this founding application. The private field assessment is still required.";
export function reviewEligibility(mode) {
  const verified="SELECT account,mode,0 AS waived FROM referee_identity WHERE verified_at IS NOT NULL";
  if (mode!=="human") return "("+verified+")";
  return `(${verified} UNION ALL
    SELECT applicant,'human',1 FROM referee_applications
    WHERE method='${waiverMethod}' AND decision IS NULL AND verifier IS NULL AND decided IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM referee_identity i WHERE i.account=applicant AND i.mode='human' AND i.verified_at IS NOT NULL))`;
}
