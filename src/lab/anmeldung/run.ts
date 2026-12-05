// The two things the container does, as functions of its environment (server.ts and init.ts call them).
//
//   PUBLIC_ORIGIN   the address people open, https://… (required)
//   SECRET_FILE     the file with the secret the keys come from (required; see keys.ts)
//   DATA_DIR        where the store's file lives (default /data)
//   SERVICE_DID     the service's DID, as `init` answered it (required to serve; optional for init: with it
//                   init writes nothing and checks that the store opens for this DID)
//   PORT            the port inside the container (default 8080)
import type { Server } from 'node:http'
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
