import { readFileSync, writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { pollTable, rightsTable, wakeTable } from '../src/lab/wecken-zaehlung/study'

// Writes the result tables into src/lab/wecken-zaehlung/README.md. Long; runs only with ZAEHLUNG_REPORT=1.
const README = new URL('../src/lab/wecken-zaehlung/README.md', import.meta.url)

function put (text: string, name: string, table: string): string {
  const a = `<!-- ${name}:start -->`, b = `<!-- ${name}:end -->`, i = text.indexOf(a), j = text.indexOf(b)
  if (i < 0 || j < i) throw new Error(`README has no block ${name}`)
  return text.slice(0, i + a.length) + '\n' + table + '\n' + text.slice(j)
}

test.runIf(process.env.ZAEHLUNG_REPORT === '1')('write the result tables', () => {
  const say = (s: string): void => { process.stderr.write(`done: ${s}\n`) }
  let text = readFileSync(README, 'utf8')
  text = put(text, 'rights', rightsTable())
  writeFileSync(README, text)
  text = put(text, 'poll', pollTable(say))
  writeFileSync(README, text)
  text = put(text, 'wake', wakeTable(say))
  writeFileSync(README, text)
}, 3_600_000)
