import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { graphTable, ROWS, TIMING_HEAD, timingLine } from '../src/lab/mediator-senden/study'

// Writes the tables of src/lab/mediator-senden/README.md, only with SENDING_REPORT: the parts `graph` and `0`, `1`, ...
// (one row each) can run side by side and leave their text in node_modules/.mediator-senden; `write`, last, puts it in.
const part = process.env.SENDING_REPORT ?? '', dir = new URL('../node_modules/.mediator-senden/', import.meta.url), README = new URL('../src/lab/mediator-senden/README.md', import.meta.url)
test.runIf(part !== '')(`report: ${part}`, () => {
  mkdirSync(dir, { recursive: true })
  if (part === 'graph') writeFileSync(new URL('graph', dir), graphTable())
  else if (part === 'write') {
    const read = (name: string): string => readFileSync(new URL(name, dir), 'utf8')
    let text = readFileSync(README, 'utf8')
    for (const [name, body] of [['timing', [TIMING_HEAD, ...ROWS.map((_, i) => read(String(i)))].join('\n')], ['graph', read('graph')]] as const) {
      const a = `<!-- ${name}:start -->`, b = `<!-- ${name}:end -->`, i = text.indexOf(a), j = text.indexOf(b)
      if (i < 0 || j < i) throw new Error(`README has no block ${name}`)
      text = `${text.slice(0, i + a.length)}\n${body}\n${text.slice(j)}`
    }
    writeFileSync(README, text)
  } else {
    const row = ROWS[Number(part)]
    if (!row || String(Number(part)) !== part) throw new Error(`unknown part ${part}: graph, write or 0 to ${ROWS.length - 1}`)
    writeFileSync(new URL(part, dir), timingLine(row))
  }
}, 600_000)
