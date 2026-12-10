// npx tsx src/lab/own-devices/write-traces.ts — writes traces/*.json from the rule.
import { mkdirSync, writeFileSync } from 'node:fs'
import { build } from './traces'
mkdirSync(new URL('./traces/', import.meta.url), { recursive: true })
for (const t of build()) writeFileSync(new URL(`./traces/${t.name}.json`, import.meta.url), JSON.stringify(t, null, 2) + '\n')
