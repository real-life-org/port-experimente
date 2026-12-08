// npx tsx src/lab/wiedererkennung/write-lib-run.ts — writes lib-run.expected.json: what the library does with the traces today.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { runOnLibrary, type Ceremony, type LibRun } from './lib-run'
import type { Trace } from './traces'
const dir = new URL('./traces/', import.meta.url)
const out: Record<string, Record<string, LibRun>> = {}
for (const ceremony of ['shared-connect', 'encounter-scan'] as Ceremony[]) {
  out[ceremony] = {}
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const t = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace
    out[ceremony][t.name] = await runOnLibrary(t, ceremony)
  }
}
writeFileSync(new URL('./lib-run.expected.json', import.meta.url), JSON.stringify(out, null, 2) + '\n')
