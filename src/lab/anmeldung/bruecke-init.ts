// `node bruecke-init.mjs`, once, before the bridge's first start (run.ts `initBridge`): the service's first
// entry and the key the ID tokens are signed with. Prints the line for the bridge's configuration.
import { initBridge } from './run'

initBridge(process.env).then(
  (did) => { console.log(`SERVICE_DID=${did}`) },
  (e: unknown) => { console.error(e instanceof Error ? e.message : 'init failed'); process.exit(1) },
)
