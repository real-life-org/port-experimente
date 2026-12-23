// Bundles web/ into the app's assets: one local script, nothing loaded from elsewhere.
import { copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), outDir = at('android/app/src/main/assets/')
await build({ root: at('web/'), configFile: false, logLevel: 'warn', publicDir: false,
  build: { outDir, emptyOutDir: true, minify: false, target: 'chrome113', lib: { entry: at('web/main.ts'), name: 'probe', formats: ['iife'], fileName: () => 'main.js' } } })
copyFileSync(at('web/index.html'), `${outDir}index.html`)
console.log('android/app/src/main/assets/: index.html, main.js')
