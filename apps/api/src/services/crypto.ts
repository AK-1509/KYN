/** Web Crypto helpers that run identically in Workers, browsers and Node 20+. */

import { AUTH_KDF_ITERATIONS } from "@kyn/shared";

const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64url(a);
}

export function newId(prefix = ""): string {
  return `${prefix}${randomToken(12)}`;
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Server half of the password scheme. The browser stretches the password with
 * PBKDF2 (AUTH_KDF_ITERATIONS, see @kyn/shared authKey.ts) and sends the derived
 * key; the server stores a salted SHA-256 of it. `iterations` records the client
 * work factor so a future change can be detected per row.
 */
export async function hashAuthKey(authKey: string, saltB64?: string): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = saltB64 ? fromB64url(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const material = new Uint8Array(salt.length + authKey.length);
  material.set(salt, 0);
  material.set(enc.encode(authKey), salt.length);
  const d = await crypto.subtle.digest("SHA-256", material);
  return { hash: b64url(new Uint8Array(d)), salt: b64url(salt), iterations: AUTH_KDF_ITERATIONS };
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Rows written under another scheme (or the demo placeholder) never verify. */
export async function verifyAuthKey(authKey: string, row: { passwordHash: string; passwordSalt: string; passwordIterations: number }): Promise<boolean> {
  if (row.passwordIterations !== AUTH_KDF_ITERATIONS || !row.passwordSalt) return false;
  const h = await hashAuthKey(authKey, row.passwordSalt);
  return timingSafeEqual(h.hash, row.passwordHash);
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** AES-GCM encryption for OAuth tokens at rest. Output: iv.ciphertext (base64url). */
export async function encryptSecret(plain: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), enc.encode(plain));
  return `${b64url(iv)}.${b64url(new Uint8Array(ct))}`;
}

export async function decryptSecret(blob: string, secret: string): Promise<string> {
  const [iv, ct] = blob.split(".");
  if (!iv || !ct) throw new Error("malformed secret");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64url(iv) as BufferSource }, await aesKey(secret), fromB64url(ct) as BufferSource);
  return new TextDecoder().decode(pt);
}
