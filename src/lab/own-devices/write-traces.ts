// npx tsx src/lab/own-devices/write-traces.ts — writes traces/*.json, traces-login/*.json and traces-pair/*.json from the rules.
import { mkdirSync, writeFileSync } from 'node:fs'
import { build } from './traces'
import { build as buildLogin } from './login-traces'
import { build as buildPair } from './pair-traces'
for (const [dir, traces] of [['traces', build()], ['traces-login', buildLogin()], ['traces-pair', buildPair()]] as const) {
  mkdirSync(new URL(`./${dir}/`, import.meta.url), { recursive: true })
  for (const t of traces) writeFileSync(new URL(`./${dir}/${t.name}.json`, import.meta.url), JSON.stringify(t, null, 2) + '\n')
}
