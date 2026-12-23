import { mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { HEAD, POLL_ROWS, pollRow, rightsTable, WAKE_ROWS, wakeRow, weeksTable } from '../src/lab/wecken-zaehlung/study'

// Writes the result tables into src/lab/wecken-zaehlung/README.md. Hours in one process; runs only with
// ZAEHLUNG_REPORT: `all`, or one part, so that the parts can run side by side: `frame` first (the rights table and
// empty tables for the rest), then `weeks`, `wake0`, `wake1`, ... and `poll0`, `poll1`, ...
const README = new URL('../src/lab/wecken-zaehlung/README.md', import.meta.url), part = process.env.ZAEHLUNG_REPORT ?? ''

/** The parts write the same file from several processes: one at a time, or a row written by another is lost.
 *  `change` runs under the lock: it only inserts what was computed before. */
function put (name: string, change: (block: string) => string): void {
  const lock = new URL('../node_modules/.wecken-zaehlung-report.lock', import.meta.url), until = Date.now() + 60_000
  for (;;) {
    try { mkdirSync(lock); break } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      if (Date.now() > until) throw new Error(`still locked after a minute; if no other part is running, a killed run left it: remove ${lock.pathname}`)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
  try { replace(name, change) } finally { rmdirSync(lock) }
}
function replace (name: string, change: (block: string) => string): void {
  const text = readFileSync(README, 'utf8'), a = `<!-- ${name}:start -->`, b = `<!-- ${name}:end -->`, i = text.indexOf(a), j = text.indexOf(b)
  if (i < 0 || j < i) throw new Error(`README has no block ${name}`)
  writeFileSync(README, text.slice(0, i + a.length) + '\n' + change(text.slice(i + a.length, j).trim()) + '\n' + text.slice(j))
}
const TABLES = { wake: { names: WAKE_ROWS.map((x) => x[0]), row: wakeRow }, poll: { names: POLL_ROWS.map((x) => x[0]), row: pollRow } }
const row = (table: keyof typeof TABLES, i: number): void => {
  const t = TABLES[table], made = t.row(i)
  put(table, (block) => {
    const lines = block.split('\n'), at = lines.findIndex((l) => l.startsWith(`| ${t.names[i]} |`))
    if (at < 0) throw new Error(`no row ${t.names[i]}: run the part "frame" first`)
    lines[at] = made
    return lines.join('\n')
  })
}

test.runIf(part !== '')(`write the result tables: ${part}`, () => {
  const all = part === 'all', kinds = ['wake', 'poll'] as const
  const known = ['all', 'frame', 'weeks', ...kinds.flatMap((k) => TABLES[k].names.map((_, i) => `${k}${i}`))]
  if (!known.includes(part)) throw new Error(`unknown part ${part}; known: ${known.join(', ')}`)
  if (all || part === 'frame') {
    const made = rightsTable()
    put('rights', () => made)
    for (const k of kinds) put(k, () => [HEAD, ...TABLES[k].names.map((x) => `| ${x} | not computed |`)].join('\n'))
  }
  if (all || part === 'weeks') {
    const made = weeksTable()
    put('weeks', () => made)
  }
  for (const k of kinds) TABLES[k].names.forEach((_, i) => { if (all || part === `${k}${i}`) row(k, i) })
}, 14_400_000)
