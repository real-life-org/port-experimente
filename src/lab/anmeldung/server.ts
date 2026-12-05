// The demo as a service (deploy/anmeldung/): plain http behind a TLS-terminating proxy (Traefik). Bundled
// with everything it needs by scripts/build-anmeldung-server.mjs; the container runs `node server.mjs`.
// Its environment: run.ts.
import { main } from './run'

main(process.env).then(
  ({ port }) => { console.log(`Beispiel-Web-App: ${process.env.PUBLIC_ORIGIN} (Port ${port})`) },
  (e: unknown) => { console.error(e instanceof Error ? e.message : 'the service did not start'); process.exit(1) },
)
