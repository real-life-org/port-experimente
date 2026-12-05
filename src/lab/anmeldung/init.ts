// `node init.mjs`, once, before the service's first start (run.ts `init`). Prints the line for the
// service's configuration.
import { init } from './run'

init(process.env).then(
  (did) => { console.log(`SERVICE_DID=${did}`) },
  (e: unknown) => { console.error(e instanceof Error ? e.message : 'init failed'); process.exit(1) },
)
