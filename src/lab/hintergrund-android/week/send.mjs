#!/usr/bin/env node
// Puts the planned test messages into the mailboxes, each when it is due, and writes down what the mediator said. It
// runs for the whole week on a machine that stays on, and can be started again: every attempt is on disk before it is
// made, and what was attempted is never sent again. What came due while this was not running is missed, never sent late.
//
//   node week/send.mjs <folder>        the folder week/drive.mjs start made (week.json)
//
// The clock of this machine says only when to send. When a message was stored is said by the mediator's own clock.
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { deposit, freshSender } from '../deposit.mjs'
import { hold } from '../device.mjs'
import { linesOf } from './judge.ts'

const LATE_MS = 60_000, begun = Date.now()
const folder = process.argv[2]
if (!folder) { console.error('send.mjs <folder>'); process.exit(2) }
const week = JSON.parse(readFileSync(join(folder, 'week.json'), 'utf8')), file = join(folder, 'sent.jsonl')
if (!week.trial || !week.accounts) { console.error('the folder holds no week that was started'); process.exit(2) }

// two senders at once would send twice; the system lets go of the lock when this process ends, however it ends
try { hold(join(folder, 'send.lock'), 'this week') } catch (e) { console.error(e.message); process.exit(2) }

const text = existsSync(file) ? readFileSync(file, 'utf8') : '', known = linesOf(text).entries
if (known.some((e) => e.trial !== week.trial)) { console.error('sent.jsonl is of another week'); process.exit(2) }
const out = openSync(file, 'a')
// a line that was cut off stays alone, so that the next one can be read
if (text && !text.endsWith('\n')) writeSync(out, '\n')
const write = (e) => { writeSync(out, `${JSON.stringify({ ...e, trial: week.trial })}\n`); fsyncSync(out); console.log(new Date().toISOString(), e.kind, e.n ?? '') }
const settled = new Set(known.filter((e) => ['stored', 'unproven', 'missed'].includes(e.kind)).map((e) => e.n))
// one sender for each account, as one contact is one relationship; its keys live in this process only
const senders = week.accounts.map(() => freshSender())

write({ kind: 'up', at: begun })
for (const e of known) if (e.kind === 'trying' && !settled.has(e.n)) { settled.add(e.n); write({ kind: 'unproven', n: e.n, account: e.account, at: Date.now(), why: 'the sender ended during the attempt' }) }
for (const p of week.plan) {
  if (settled.has(p.n)) continue
  // in steps, so that a clock that was set or a machine that slept is noticed
  while (Date.now() < p.at) await new Promise((r) => setTimeout(r, Math.min(p.at - Date.now(), 30_000)))
  const at = Date.now()
  if (p.at < begun || at > p.at + LATE_MS) { write({ kind: 'missed', n: p.n, at }); continue }
  write({ kind: 'trying', n: p.n, account: p.account, at })
  try {
    const { id, before, after } = await deposit({ mediatorDid: week.mediatorDid, base: week.senderBase }, senders[p.account], week.accounts[p.account], true)
    write({ kind: 'stored', n: p.n, account: p.account, id, before, after, at: Date.now() })
  } catch (e) {
    // it may be stored or not: the mediator did not say so
    write({ kind: 'unproven', n: p.n, account: p.account, at: Date.now(), why: String(e.message).replace(/\b(https?|did):\S+/g, '<…>').slice(0, 120) })
  }
}
write({ kind: 'through', at: Date.now() })
closeSync(out)
