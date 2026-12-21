// npx tsx src/lab/wecken/write-traces.ts [b1|b2]: writes traces/*.json, traces-b1/*.json, traces-b2/*.json and the walk
// counts from the walks; with an argument, only that flow.
import { mkdirSync, writeFileSync } from 'node:fs'
import { walk } from './enumerate'
import { walk as walkB } from './register-walk'
import { build as buildB } from './register-traces'
import { buildB2 } from './register-forget'
import { SETUPS_B, SETUPS_B2 } from './register-setups'
import { SETUPS } from './setups'
import { build } from './traces'
const only = process.argv[2]
if (!only) {
  for (const t of build()) writeFileSync(new URL(`./traces/${t.name}.json`, import.meta.url), JSON.stringify(t, null, 2) + '\n')
  writeFileSync(new URL('./walk.expected.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(SETUPS).map(([n, s]) => [n, walk(s)])), null, 2) + '\n')
}
if (!only || only === 'b1') {
  mkdirSync(new URL('./traces-b1/', import.meta.url), { recursive: true })
  for (const t of buildB()) writeFileSync(new URL(`./traces-b1/${t.name}.json`, import.meta.url), JSON.stringify(t, null, 2) + '\n')
  writeFileSync(new URL('./register-walk.expected.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(SETUPS_B).map(([n, s]) => [n, walkB(s)])), null, 2) + '\n')
}
if (!only || only === 'b2') {
  mkdirSync(new URL('./traces-b2/', import.meta.url), { recursive: true })
  for (const t of buildB2()) writeFileSync(new URL(`./traces-b2/${t.name}.json`, import.meta.url), JSON.stringify(t, null, 2) + '\n')
  writeFileSync(new URL('./forget-walk.expected.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(SETUPS_B2).map(([n, s]) => [n, walkB(s)])), null, 2) + '\n')
}
