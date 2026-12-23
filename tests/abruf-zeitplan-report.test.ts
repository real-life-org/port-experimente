import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { costTable, LEAK_HEAD, leakLine, LIVES, PLANS } from '../src/lab/abruf-zeitplan/study'
import { LIFE, type Life, type Plan } from '../src/lab/abruf-zeitplan/device'

// Writes the tables of src/lab/abruf-zeitplan/README.md, only with ABRUF_REPORT: the parts `cost` and `0`, `1`, ...
// (one row each) can run side by side and leave their text in node_modules/.abruf-zeitplan; `write`, last, puts it in.
const part = process.env.ABRUF_REPORT ?? '', dir = new URL('../node_modules/.abruf-zeitplan/', import.meta.url), README = new URL('../src/lab/abruf-zeitplan/README.md', import.meta.url)
const rows = (xs: [string, Plan, Life][]): [string, Plan, Life, number][] => xs.flatMap(([n, p, l]) => [4, 16].map((w): [string, Plan, Life, number] => [n, p, l, w]))
const plans = rows(PLANS.map(([n, p]) => [n, p, LIFE])), lives = rows(LIVES), all = [...plans, ...lives]

test.runIf(part !== '')(`report: ${part}`, () => {
  mkdirSync(dir, { recursive: true })
  const read = (name: string): string => readFileSync(new URL(name, dir), 'utf8')
  if (part === 'cost') writeFileSync(new URL('cost', dir), costTable())
  else if (part === 'write') {
    let text = readFileSync(README, 'utf8')
    const line = (_: unknown, i: number): string => read(String(i))
    for (const [name, body] of [['plans', [LEAK_HEAD, ...plans.map(line)].join('\n')], ['lives', [LEAK_HEAD, ...lives.map((x, i) => line(x, plans.length + i))].join('\n')], ['cost', read('cost')]] as const) {
      const a = `<!-- ${name}:start -->`, b = `<!-- ${name}:end -->`, i = text.indexOf(a), j = text.indexOf(b)
      if (i < 0 || j < i) throw new Error(`README has no block ${name}`)
      text = `${text.slice(0, i + a.length)}\n${body}\n${text.slice(j)}`
    }
    writeFileSync(README, text)
  } else {
    const row = all[Number(part)]
    if (!row || String(Number(part)) !== part) throw new Error(`unknown part ${part}: cost, write or 0 to ${all.length - 1}`)
    writeFileSync(new URL(part, dir), leakLine(...row))
  }
}, 3_600_000)
