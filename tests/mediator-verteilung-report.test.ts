import { readFileSync, writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { CONTACTS, table } from '../src/lab/mediator-verteilung/study'

// Writes the tables of src/lab/mediator-verteilung/README.md, only with SPREAD_REPORT=1.
const README = new URL('../src/lab/mediator-verteilung/README.md', import.meta.url)
test.runIf(process.env.SPREAD_REPORT === '1')('report', () => {
  let text = readFileSync(README, 'utf8')
  for (const n of CONTACTS) {
    const a = `<!-- n${n}:start -->`, b = `<!-- n${n}:end -->`, i = text.indexOf(a), j = text.indexOf(b)
    if (i < 0 || j < i) throw new Error(`README has no block n${n}`)
    text = `${text.slice(0, i + a.length)}\n${table(n)}\n${text.slice(j)}`
  }
  writeFileSync(README, text)
}, 600_000)
