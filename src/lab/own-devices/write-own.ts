// Writes the record of OWN.md from a run of every case, and the comparison
// with the published library from a run against it:
// `npx tsx src/lab/own-devices/write-own.ts`. The test compares the page
// with what this gives.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ALL, showHand, showOffer, type Hand } from './own-rule'
import { CASES, MUTATIONS, type Seen } from './own-cases'
import { describe, run, type Line } from './own-run'

const cell = (s: string): string => s.replace(/\|/g, '\\|')
const list = (xs: string[]): string => (xs.length ? cell(xs.join('; ')) : 'nothing')
const show = (v: Seen[keyof Seen]): string => (v === undefined ? 'nothing' : Array.isArray(v) ? list(v.map((x: string | Hand) => (typeof x === 'string' ? x : showHand(x)))) : cell(v))
const sameRows = (l: Line): boolean => JSON.stringify([...l.saw.wrote].sort()) === JSON.stringify([...l.rows].sort())
const row = (l: Line): string => `| ${l.part} ${l.step} | ${cell(describe(l.did))} | ${cell(l.saw.answer)} | ${list(l.saw.wrote)} | ${show(l.saw.handed)} | ${l.did.t === 'carry' ? (l.saw.called?.length ? cell(l.saw.called.map(showOffer).join('; ')) : 'no call') : ''} | ${sameRows(l) ? 'yes' : 'NO'} | ${l.the ?? ''} |`

export function table (): string {
  const out: string[] = []
  for (const c of CASES) {
    const v = run(c)
    out.push(`### ${c.id}`, '', `Meant (the author's words, not checked): ${c.about}.`, '')
    out.push(`Verdict of the record: ${v.passed ? 'every step as expected, the start\'s too, and every transition named by one step' : `NOT as expected: ${v.faults.map((f) => `${f.part} ${f.step}: ${f.what}`).join(' / ')}`}.`, '')
    out.push('| Step | Done | Answer | Wrote in its one write | Given out for the carrier, in order | Called at the carrier | The write is the change of state | Carries |', '|---|---|---|---|---|---|---|---|')
    for (const l of v.lines) out.push(row(l))
    out.push('', 'Transitions the case must carry (checked: a step of the case names each; the text is what is meant by it):', '')
    for (const [id, text] of Object.entries(c.needs)) out.push(`- \`${id}\`: ${text}`)
    out.push('')
  }
  out.push('### A check taken away', '', 'For each check: the case that then fails, the first step that differs, and what is seen there instead. "Also": later observations of the same run in which the unallowed effect itself shows.', '', '| Without | Case | First step that differs | Field | Seen there | Expected there | Also | Other cases that fail |', '|---|---|---|---|---|---|---|---|')
  for (const m of MUTATIONS) {
    const v = run(CASES.find((c) => c.id === m.case)!, { ...ALL, [m.without]: false })
    const steps = v.lines.filter((l) => l.part === 'step')
    const at = v.first && v.first.part === 'step' ? steps[v.first.step] : undefined
    const also = (m.also ?? []).map((a) => `step ${a.step} ${a.field}: ${show(steps[a.step]!.saw[a.field])}`).join(' / ')
    out.push(`| ${m.without} | ${m.case} | ${v.first ? `${v.first.part} ${v.first.step}` : 'none: the case passes'} | ${m.field} | ${at ? show(at.saw[m.field]) : ''} | ${at ? show(at.expected[m.field]) : ''} | ${also} | ${CASES.filter((c) => c.id !== m.case && !run(c, { ...ALL, [m.without]: false }).passed).map((c) => c.id).join(', ') || 'none'} |`)
  }
  return out.join('\n') + '\n'
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { libTable } = await import('./own-lib')
  const path = fileURLToPath(new URL('./OWN.md', import.meta.url))
  let page = readFileSync(path, 'utf8')
  for (const [mark, text] of [['record', table()], ['lib', await libTable()]] as const) {
    const [head, rest] = page.split(`<!-- ${mark} -->`)
    const tail = rest?.split(`<!-- /${mark} -->`)[1]
    if (head === undefined || tail === undefined) throw new Error(`OWN.md has no ${mark} markers`)
    page = `${head}<!-- ${mark} -->\n\n${text}\n<!-- /${mark} -->${tail}`
  }
  writeFileSync(path, page)
}
