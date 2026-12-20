// Writes the table of OWN.md from the record of a run of every case:
// `npx tsx src/lab/own-devices/write-own.ts`. The test compares the page
// with what this gives.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ALL } from './own-rule'
import { CASES, MUTATIONS } from './own-cases'
import { run } from './own-run'

const cell = (s: string): string => s.replace(/\|/g, '\\|')

export function table (): string {
  const out: string[] = []
  for (const c of CASES) {
    const v = run(c)
    out.push(`### ${c.id}: ${c.about}`, '', `Start: ${c.start.length} step(s) before the record. Verdict of the record: ${v.passed ? 'as expected at every step' : `NOT as expected, first at step ${v.first?.step}: ${v.first?.what}`}.`, '', '| Step | Done | Answer | Wrote in its one write | Handed to the carrier | The case is about |', '|---|---|---|---|---|---|')
    for (const l of v.lines) out.push(`| ${l.step} | ${cell(l.did)} | ${cell(l.saw.answer)} | ${l.saw.wrote.length ? cell(l.saw.wrote.join('; ')) : 'nothing'} | ${l.saw.handed.length ? cell(l.saw.handed.join('; ')) : 'nothing'} | ${l.the ? cell(l.the) : ''} |`)
    out.push('')
  }
  out.push('### A check taken away', '', '| Without | Case | First step that differs | Answer there |', '|---|---|---|---|')
  for (const m of MUTATIONS) {
    const v = run(CASES.find((c) => c.id === m.case)!, { ...ALL, [m.without]: false })
    out.push(`| ${m.without} | ${m.case} | ${v.first?.step ?? 'none'} | ${cell(v.first ? v.lines[v.first.step]!.saw.answer : 'the case passes')} |`)
  }
  return out.join('\n') + '\n'
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = fileURLToPath(new URL('./OWN.md', import.meta.url))
  const page = readFileSync(path, 'utf8')
  const [head, rest] = page.split('<!-- record -->')
  const tail = rest?.split('<!-- /record -->')[1]
  if (head === undefined || tail === undefined) throw new Error('OWN.md has no record markers')
  writeFileSync(path, `${head}<!-- record -->\n\n${table()}\n<!-- /record -->${tail}`)
}
