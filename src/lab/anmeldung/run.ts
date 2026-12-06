// The two things the container does, as functions of its environment (server.ts and init.ts call them).
//
//   PUBLIC_ORIGIN   the address people open, https://… (required)
//   SECRET_FILE     the file with the secret the keys come from (required; see keys.ts)
//   DATA_DIR        where the store's file lives (default /data)
//   SERVICE_DID     the service's DID, as `init` answered it (required to serve; optional for init: with it
//                   init writes nothing and checks that the store opens for this DID)
//   PORT            the port inside the container (default 8080)
import type { Server } from 'node:http'
import { closeSync, existsSync, linkSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { serveBridge, signingKeyOf } from './bridge'
import { serve } from './http'
import { readSecret } from './keys'
import { initService, openService } from './service'

type Env = Readonly<Record<string, string | undefined>>
export const dbPathOf = (dir: string): string => `${dir.replace(/\/+$/, '')}/login.sqlite`

/** Open the service and listen. It does not listen before its own log is open: an empty store, another
 *  secret or another DID end the start. */
export async function main (env: Env): Promise<{ server: Server, port: number, close: () => Promise<void> }> {
  const publicOrigin = env.PUBLIC_ORIGIN, did = env.SERVICE_DID, secretFile = env.SECRET_FILE
  if (!publicOrigin || !did || !secretFile) throw new Error('PUBLIC_ORIGIN, SERVICE_DID and SECRET_FILE are required')
  const opened = await openService({ publicOrigin, did, secret: readSecret(secretFile), dbPath: dbPathOf(env.DATA_DIR ?? '/data') })
  try {
    // behind one proxy: the last entry of X-Forwarded-For is the proxy's word for who sent the request
    const { server, port } = await serve({ service: opened.service, publicOrigin, port: Number(env.PORT ?? 8080), host: env.HOST ?? '0.0.0.0', clientAddress: 'forwarded' })
    let closing: Promise<void> | null = null
    const close = (): Promise<void> => (closing ??= new Promise<void>((done) => { server.close(() => { opened.close(); done() }); server.closeAllConnections() }))
    return { server, port, close }
  } catch (e) { opened.close(); throw e }
}

/** Run once by the operator, before the first start: writes the first entry of the service's DID log into a
 *  store that does not exist yet and answers the DID, which becomes SERVICE_DID. */
export async function init (env: Env): Promise<string> {
  const publicOrigin = env.PUBLIC_ORIGIN, secretFile = env.SECRET_FILE
  if (!publicOrigin || !secretFile) throw new Error('PUBLIC_ORIGIN and SECRET_FILE are required')
  return initService({ publicOrigin, secret: readSecret(secretFile), dbPath: dbPathOf(env.DATA_DIR ?? '/data'), ...(env.SERVICE_DID ? { did: env.SERVICE_DID } : {}) })
}

// ── the bridge (bridge.ts) ─────────────────────────────────────────────────
//   OIDC_CLIENT_ID            the one client's id
//   OIDC_CLIENT_SECRET_FILE   the file with the client's secret (one line)
//   OIDC_REDIRECT_URI         the address a code goes to; several, apart by blanks, where the client is
//                             reached under several names (a request names one of them)
//   BRIDGE_NAME               the name the page shows (optional)
//   BRIDGE_LIMIT              how many requests are begun in ten minutes (optional)
// The key the ID tokens are signed with lives beside the store (`oidc-key.pem`), made by `initBridge`.
export const oidcKeyPathOf = (dir: string): string => `${dir.replace(/\/+$/, '')}/oidc-key.pem`

/** Open the service and listen as the bridge. Nothing listens before the service's own log is open and
 *  the client, its secret and the signing key are there. */
export async function mainBridge (env: Env): Promise<{ server: Server, port: number, close: () => Promise<void> }> {
  const publicOrigin = env.PUBLIC_ORIGIN, did = env.SERVICE_DID, secretFile = env.SECRET_FILE
  const clientId = env.OIDC_CLIENT_ID, clientSecretFile = env.OIDC_CLIENT_SECRET_FILE
  const redirectUris = (env.OIDC_REDIRECT_URI ?? '').split(/\s+/).filter((uri) => uri !== '')
  if (!publicOrigin || !did || !secretFile) throw new Error('PUBLIC_ORIGIN, SERVICE_DID and SECRET_FILE are required')
  if (!clientId || !clientSecretFile || redirectUris.length === 0) throw new Error('OIDC_CLIENT_ID, OIDC_CLIENT_SECRET_FILE and OIDC_REDIRECT_URI are required')
  const dir = env.DATA_DIR ?? '/data'
  const clientSecret = readFileSync(clientSecretFile, 'utf8').trim()
  if (clientSecret.length < 32) throw new Error('the client secret file holds fewer than 32 characters')
  const limit = env.BRIDGE_LIMIT ? Number(env.BRIDGE_LIMIT) : undefined
  if (!existsSync(oidcKeyPathOf(dir))) throw new Error('there is no signing key: run init first')
  const signingKeyPem = readFileSync(oidcKeyPathOf(dir), 'utf8')
  const opened = await openService({ publicOrigin, did, secret: readSecret(secretFile), dbPath: dbPathOf(dir) })
  try {
    const { server, port } = await serveBridge(
      { service: opened.service, publicOrigin, port: Number(env.PORT ?? 8080), host: env.HOST ?? '0.0.0.0', clientAddress: 'forwarded' },
      { clientId, clientSecret, redirectUris, signingKeyPem, store: opened.store, ...(env.BRIDGE_NAME ? { name: env.BRIDGE_NAME } : {}), ...(limit !== undefined ? { limit } : {}) },
    )
    let closing: Promise<void> | null = null
    const close = (): Promise<void> => (closing ??= new Promise<void>((done) => { server.close(() => { opened.close(); done() }); server.closeAllConnections() }))
    return { server, port, close }
  } catch (e) { opened.close(); throw e }
}

/** `init` for the bridge: the service's first entry as for the demo, and the key the ID tokens are signed
 *  with, made once beside the store (a key that is there is kept). Answers the DID. */
export async function initBridge (env: Env): Promise<string> {
  const did = await init(env)
  const path = oidcKeyPathOf(env.DATA_DIR ?? '/data')
  // a key that is there is kept, and must be one the bridge can sign with
  if (existsSync(path)) { signingKeyOf(readFileSync(path, 'utf8')); return did }
  // the file appears complete or not at all: written beside its name, then given its name by a link,
  // which fails where the name exists by now
  // (a name of its own for every run: what an interrupted run left behind is in nobody's way)
  const tmp = `${path}.${randomBytes(8).toString('hex')}.tmp`
  const fd = openSync(tmp, 'wx', 0o600)
  try {
    try { writeSync(fd, generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string) } finally { closeSync(fd) }
    // only a key the bridge can sign with gets the name
    signingKeyOf(readFileSync(tmp, 'utf8'))
    try { linkSync(tmp, path) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e }
  } finally { rmSync(tmp, { force: true }) }
  signingKeyOf(readFileSync(path, 'utf8'))
  return did
}
