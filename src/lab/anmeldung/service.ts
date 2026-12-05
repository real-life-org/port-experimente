// The demo's login service: the library's `createLoginService` over the SQLite store and the keys from
// the secret. Node only. Nothing here checks a token, a log or a time: the library does.
//
// The service's DID is a did:webvh on the host people open. Its first entry is written once (`initService`,
// run by the operator through init.ts) and kept in the store; the DID that came out of it is the service's
// configuration from then on. Every start opens what the store keeps (`openService`) and refuses to run
// where that is not the DID configured, where the DID is not on the public address, where the store is
// empty, or where the keys are not those of the log's head.
import { webcrypto } from 'node:crypto'
import { existsSync } from 'node:fs'
import { create, toJsonl, vh, webvh } from 'rltp-login/did-log'
import { locate } from 'rltp-login/login'
import { createLoginService, type LoginService } from 'rltp-login/login-service'
import { serviceKeys } from './keys'
import { sqliteLoginStore } from './store-sqlite'

/** the Web of Trust app's address a login link begins with */
export const APP_LINK = 'https://web-of-trust.de/a'
export const SERVICE_NAME = 'Beispiel-Web-App'

export interface ServiceConfig {
  /** the address people open, `https://host` */
  publicOrigin: string
  /** the file of the store */
  dbPath: string
  secret: Uint8Array
  now?: () => number
}

/** The host of a public address: https, no path, no port games; the caller's error throws. */
export function hostOf (publicOrigin: string): string {
  let u: URL
  try { u = new URL(publicOrigin) } catch { throw new Error('PUBLIC_ORIGIN is no address') }
  if (u.protocol !== 'https:' || u.origin !== publicOrigin) throw new Error('PUBLIC_ORIGIN must be an https origin, e.g. https://anmeldung-demo.example')
  return u.host
}

const random = (bytes: number): Uint8Array => webcrypto.getRandomValues(new Uint8Array(bytes))
const iso = (ms: number): string => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(/\.000Z$/, 'Z')

function made (config: ServiceConfig, did: string): { service: LoginService, close: () => void } {
  const store = sqliteLoginStore(config.dbPath)
  try {
    const service = createLoginService({ did, keys: serviceKeys(config.secret), now: config.now ?? Date.now, store, profile: vh, random, appLink: APP_LINK, name: SERVICE_NAME })
    return { service, close: () => store.close() }
  } catch (e) { store.close(); throw e }
}

/** Write the first entry of the service's log and install it, on a store that does not exist yet. Answers
 *  the DID, which the operator keeps as the service's configuration. With `did` nothing is written: the
 *  store is opened for that DID, as a start would, and the DID is answered where that holds. */
export async function initService (config: ServiceConfig & { did?: string }): Promise<string> {
  const host = hostOf(config.publicOrigin)
  if (config.did !== undefined) {
    const s = await openService({ ...config, did: config.did })
    s.close()
    return config.did
  }
  // one DID per store: a second first entry would be a second service beside the first, in rows of its own
  if (existsSync(config.dbPath)) throw new Error('the store exists already: init is run once, on a store that does not exist yet')
  const keys = serviceKeys(config.secret)
  const now = (config.now ?? Date.now)()
  const log = await create({ profile: webvh(host), updateKey: await keys.update(0), next: [(await keys.update(1)).publicKey], authKey: (await keys.auth(0)).publicKey, time: iso(now) })
  const did = String(log[0]?.state.id)
  const { service, close } = made(config, did)
  try {
    await service.open({ log: toJsonl(log) })
    if (await service.didLog() === null) throw new Error('the log was not installed')
  } finally { close() }
  return did
}

/** Open the service for the DID configured. Throws, and nothing listens, where the store does not keep
 *  that DID's log, the keys are not its head's, or the DID does not live on the public address. */
export async function openService (config: ServiceConfig & { did: string }): Promise<{ service: LoginService, close: () => void }> {
  hostOf(config.publicOrigin)
  const where = locate(config.did)
  if ('error' in where) throw new Error(`SERVICE_DID is no did:webvh the service can run under: ${where.error}`)
  if (where.origin !== config.publicOrigin) throw new Error('SERVICE_DID does not live on PUBLIC_ORIGIN')
  if (where.logUrl !== `${config.publicOrigin}/.well-known/did.jsonl`) throw new Error('SERVICE_DID has a path: the service serves its log at /.well-known/did.jsonl only')
  const s = made(config, config.did)
  try {
    // no log handed in: only what the store keeps opens (an empty store throws here)
    await s.service.open()
    if (await s.service.didLog() === null) throw new Error('the store keeps no log for SERVICE_DID: run init first')
    return s
  } catch (e) { s.close(); throw e }
}
