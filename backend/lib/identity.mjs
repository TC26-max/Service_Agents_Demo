// lib/identity.mjs: proves that a request comes from this project's own nightly job, with no password stored anywhere.
//
// GitHub signs a short-lived identity token for each workflow run. The job sends it along, and this file checks the
// signature against GitHub's public keys and then checks who the token is about: this owner, this repository, the
// main branch, the nightly workflow. A fork, another branch or another workflow gets nothing.
import crypto from "node:crypto";

const ISSUER = "https://token.actions.githubusercontent.com";
export const AUDIENCE = "nimbus-nightly";
const OWNER_ID = "266329742"; // the account's number, which stays the same if the account is renamed
const REPOSITORIES = ["service_agents_demo", "nimbus"];
const WORKFLOW = "/.github/workflows/nightly.yml@refs/heads/main";

let keys = { at: 0, list: [] };
async function publicKeys(now) {
  if (now - keys.at < 3600e3 && keys.list.length) return keys.list;
  const r = await fetch(ISSUER + "/.well-known/jwks", { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error("jwks " + r.status);
  keys = { at: now, list: (await r.json()).keys || [] };
  return keys.list;
}
const part = (s) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

export async function isNightlyJob(req, now = Date.now()) {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(String(req.headers.authorization || ""))?.[1];
  if (!token || token.length > 8000) return false;
  try {
    const [head, body, signature] = token.split(".");
    const { alg, kid } = part(head);
    if (alg !== "RS256") return false;
    const key = (await publicKeys(now)).find((k) => k.kid === kid && k.kty === "RSA");
    if (!key) return false;
    const good = crypto.verify(
      "RSA-SHA256",
      Buffer.from(head + "." + body),
      crypto.createPublicKey({ key, format: "jwk" }),
      Buffer.from(signature, "base64url"),
    );
    if (!good) return false;
    const c = part(body);
    const seconds = now / 1000;
    const repo = String(c.repository || "")
      .toLowerCase()
      .split("/")[1];
    return (
      c.iss === ISSUER &&
      c.aud === AUDIENCE &&
      c.exp > seconds &&
      (c.nbf ?? 0) <= seconds + 60 &&
      String(c.repository_owner_id) === OWNER_ID &&
      REPOSITORIES.includes(repo) &&
      c.ref === "refs/heads/main" &&
      String(c.workflow_ref || "").toLowerCase() === (c.repository + WORKFLOW).toLowerCase()
    );
  } catch (e) {
    console.warn("[nimbus] identity:", e && e.message);
    return false;
  }
}
