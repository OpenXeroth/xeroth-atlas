import { createRemoteJWKSet, jwtVerify } from "jose";
import { insist } from "./record.mjs";

const signingKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function requireGoogleJob(req, subject, audience, keys = signingKeys) {
  const bearer = req.headers.get("authorization") || "";
  insist(subject && bearer.startsWith("Bearer "), "Job identity required", 403);
  try {
    await jwtVerify(bearer.slice(7), keys, {
      algorithms: ["RS256"], issuer: "https://accounts.google.com",
      audience, subject, requiredClaims: ["exp"],
    });
  } catch {
    insist(false, "Job identity required", 403);
  }
}
