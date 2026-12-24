#!/usr/bin/env node
// Puts the planned test messages into the mailboxes, each when it is due, and writes down what the mediator said. It
// runs for the whole week on a machine that stays on, and can be started again: what was sent is not sent again, and
// what came due while it was not running is written down as missed, never sent late.
//
//   node week/send.mjs <folder>        the folder week/drive.mjs start made (week.json)
//
// The clock of this machine is the clock of the deposits.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { deposit, freshSender } from '../deposit.mjs'

const LATE_MS = 60_000
const folder = process.argv[2]
if (!folder) { console.error('send.mjs <folder>'); process.exit(2) }
const week = JSON.parse(readFileSync(join(folder, 'week.json'), 'utf8')), file = join(folder, 'sent.jsonl')
const write = (e) => { appendFileSync(file, `${JSON.stringify(e)}\n`); console.log(new Date().toISOString(), e.kind, e.n ?? '') }
const known = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
const settled = new Set(known.filter((e) => e.kind !== 'up').map((e) => e.n))
// one sender for each account, as one contact is one relationship; its keys live in this process only
const senders = week.accounts.map(() => freshSender())

write({ kind: 'up', at: Date.now() })
for (const p of week.plan) {
  if (settled.has(p.n)) continue
  // in steps, so that a clock that was set or a machine that slept is noticed
  while (Date.now() < p.at) await new Promise((r) => setTimeout(r, Math.min(p.at - Date.now(), 30_000)))
  const from = Date.now()
  if (from > p.at + LATE_MS) { write({ kind: 'missed', n: p.n, at: from }); continue }
  try {
    const id = await deposit({ mediatorDid: week.mediatorDid, base: week.senderBase }, senders[p.account], week.accounts[p.account])
    write({ kind: 'stored', n: p.n, account: p.account, id, from, to: Date.now() })
  } catch (e) {
    // it may be stored or not: the mediator did not say so
    write({ kind: 'unproven', n: p.n, account: p.account, from, to: Date.now(), why: String(e.message).replace(/\b(https?|did):\S+/g, '<…>').slice(0, 120) })
  }
}
write({ kind: 'through', at: Date.now() })
