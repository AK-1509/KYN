/**
 * Client-side password stretching.
 *
 * The browser runs PBKDF2-SHA-256 (600,000 iterations, the OWASP 2023 figure)
 * and sends only the derived key. The Worker then stores and checks a salted
 * SHA-256 of that key, which costs microseconds and keeps sign-up and sign-in
 * inside the free plan's 10 ms CPU budget. The raw password never leaves the
 * browser. A stolen database still costs an attacker 600,000 PBKDF2 rounds per
 * guess, because the stored value is a hash of the stretched key.
 *
 * The salt is derived from the normalised email and a KYN-specific label, so the
 * client can compute it without asking the server for a per-user salt (which
 * would reveal whether an account exists). It is unique per account and per
 * service, which is what a salt has to be.
 */

export const AUTH_KDF_ITERATIONS = 600_000;
export const AUTH_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url without padding
const SALT_LABEL = "kyn-auth-v1:";

function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Derive the key the browser sends instead of the password. */
export async function deriveAuthKey(email: string, password: string, iterations = AUTH_KDF_ITERATIONS): Promise<string> {
  const enc = new TextEncoder();
  const subtle = globalThis.crypto.subtle;
  const salt = await subtle.digest("SHA-256", enc.encode(SALT_LABEL + normaliseEmail(email)));
  const key = await subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return toB64url(new Uint8Array(bits));
}
