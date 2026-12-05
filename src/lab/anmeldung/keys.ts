// The service's signing keys, from one secret. Node only.
//
// The library asks a service for its keys by number (`update(n)`, `auth(n)`: the head of a log with index
// n names `auth(n)` as its login key and `update(n)` as its update key, and commits to `update(n + 1)`).
// Here every key is derived from one secret of 32 bytes: HKDF-SHA-256, no salt, the info
// `anmeldung-demo service key v1 <role> <n>` (n in decimal, without sign or leading zeros), 32 bytes out,
// which are the seed of an Ed25519 key. The derivation is fixed for the life of the service's DID: a
// change of the label, the roles or the coding of the number gives other keys, and the service does not
// open its own log any more.
//
// The secret is a file with 64 hex digits (`openssl rand -hex 32`), never in the image or the repository.
import { createPrivateKey, createPublicKey, hkdfSync, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { ServiceKeys } from 'rltp-login/login-service'

export const KEY_LABEL = 'anmeldung-demo service key v1'
/** PKCS #8 of an Ed25519 private key up to its 32 bytes of seed (RFC 8410) */
const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex')

/** The secret from its file: exactly 64 hex digits, surrounding white space aside. Anything else throws,
 *  without the content. */
export function readSecret (path: string): Uint8Array {
  const text = readFileSync(path, 'utf8').trim()
  if (!/^[0-9a-f]{64}$/i.test(text)) throw new Error('the secret file does not hold 64 hex digits')
  return Uint8Array.from(Buffer.from(text, 'hex'))
}

export function serviceKeys (secret: Uint8Array): ServiceKeys {
  if (!(secret instanceof Uint8Array) || secret.length !== 32) throw new TypeError('serviceKeys: the secret is not 32 bytes')
  const held = Uint8Array.from(secret)
  const one = (role: 'update' | 'auth') => (n: number) => {
    if (!Number.isSafeInteger(n) || n < 0) throw new TypeError('serviceKeys: the number of a key is a count')
    const seed = Buffer.from(hkdfSync('sha256', held, new Uint8Array(0), `${KEY_LABEL} ${role} ${n}`, 32))
    const key = createPrivateKey({ key: Buffer.concat([PKCS8, seed]), format: 'der', type: 'pkcs8' })
    const publicKey = Uint8Array.from(createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(-32))
    return { publicKey, sign: async (bytes: Uint8Array) => Uint8Array.from(sign(null, bytes, key)) }
  }
  return { update: one('update'), auth: one('auth') }
}
