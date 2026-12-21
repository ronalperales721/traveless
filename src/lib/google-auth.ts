import { createHash, randomBytes } from "node:crypto";

export const googleNonceCookie = "traveless-google-nonce";
export const googleNonceSeconds = 600;

export function googleClientId() {
  const id = process.env.GOOGLE_CLIENT_ID;
  return id && /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(id) ? id : null;
}

export function googleChallenge() {
  const nonce = `${Date.now()}.${randomBytes(32).toString("hex")}`;
  return { nonce, hash: createHash("sha256").update(nonce).digest("hex") };
}

export function googleCredential(body: unknown, nonce: string | undefined) {
  if (!nonce || !/^\d{13}\.[a-f0-9]{64}$/.test(nonce)) return null;
  const age = Date.now() - Number(nonce.split(".")[0]);
  if (age < 0 || age >= googleNonceSeconds * 1000) return null;
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1 || !("credential" in body)) return null;
  const token = body.credential;
  if (typeof token !== "string" || token.length > 16000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  // This only checks shape; Supabase verifies Google's signature, audience, expiry and nonce.
  return { provider: "google" as const, token, nonce };
}
