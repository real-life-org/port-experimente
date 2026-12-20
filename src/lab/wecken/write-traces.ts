// npx tsx src/lab/wecken/write-traces.ts: writes traces/*.json and walk.expected.json from the walk.
import { writeFileSync } from 'node:fs'
import { walk } from './enumerate'
import { SETUPS } from './setups'
import { build } from './traces'
for (const t of build()) writeFileSync(new URL(`./traces/${t.name}.json`, import.meta.url), JSON.stringify(t, null, 2) + '\n')
writeFileSync(new URL('./walk.expected.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(SETUPS).map(([n, s]) => [n, walk(s)])), null, 2) + '\n')
