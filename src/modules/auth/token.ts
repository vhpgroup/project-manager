import { createHash, randomBytes } from "node:crypto";

/**
 * Session tokens: 32 random bytes, base64url-encoded, sent to the browser in
 * an httpOnly cookie. The database only stores the SHA-256 hex digest, so a
 * leaked database dump cannot be replayed as live sessions.
 */
export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
