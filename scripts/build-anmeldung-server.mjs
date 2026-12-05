// Builds the demo's login service (deploy/anmeldung/): the server and the init script, each one bundled
// file, into dist-anmeldung/. Everything they import (the library, qrcode) is bundled, so the image needs
// Node and these two files only. `node:sqlite` is Node's own.
import { build } from 'vite'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = fileURLToPath(new URL('../dist-anmeldung/', import.meta.url))

for (const [i, name] of ['server', 'init'].entries()) {
  await build({
    root, configFile: false, logLevel: 'warn', publicDir: false,
    ssr: { noExternal: true, target: 'node' },
    build: { outDir, emptyOutDir: i === 0, minify: false, target: 'node24', ssr: `src/lab/anmeldung/${name}.ts`, rollupOptions: { output: { entryFileNames: `${name}.mjs`, format: 'es' } } },
  })
}
console.log('dist-anmeldung/: server.mjs, init.mjs')
