/**
 * A file's fingerprint: SHA-256 of its bytes, in hex. The builder writes it
 * into the map; a player checks it against the exact file it loaded before it
 * trusts the map's times. Needs Web Crypto, which browsers offer only on a
 * secure page (HTTPS or localhost).
 */
export const canFingerprint = (): boolean => typeof globalThis.crypto?.subtle?.digest === 'function';

export async function sha256Hex(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as ArrayBuffer);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
