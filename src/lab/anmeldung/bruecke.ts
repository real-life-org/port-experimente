// The bridge as a service: `node bruecke.mjs` (run.ts `mainBridge`, bridge.ts). Its environment: run.ts.
import { mainBridge } from './run'

mainBridge(process.env).then(
  ({ port }) => { console.log(`Brücke: ${process.env.PUBLIC_ORIGIN} (Port ${port})`) },
  (e: unknown) => { console.error(e instanceof Error ? e.message : 'the bridge did not start'); process.exit(1) },
)
