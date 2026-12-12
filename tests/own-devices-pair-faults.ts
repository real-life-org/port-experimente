// own-devices, the pairing: faults built into the run, one at a time. A
// faulty part stands behind the note (`inner`, `follow`, `everything`), a
// faulty caller before the noted entry. For each: the trace it is run on,
// the step at which the run first differs from the rule, and what is wrong
// there in the run's own words.
import { comparison, type Giver, type Taker } from '../src/lab/own-devices/pairing'
import type { PairWorld, Step } from '../src/lab/own-devices/pair-run'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** an object like `real` with some entries replaced; every other entry is `real`'s */
const over = <T extends object>(real: T, entries: Record<string, (real: any) => any>): T => new Proxy(real, {
  get: (t, name: string) => (Object.hasOwn(entries, name) ? entries[name]!(t) : typeof (t as any)[name] === 'function' ? (t as any)[name].bind(t) : (t as any)[name]),
})
const text = (s: Step): string => JSON.stringify(s)

export type Case = { name: string, trace: string, tamper: (pw: PairWorld) => void, at: string, nth?: number, wrong: (got: Step, want: Step) => boolean }
export const CASES: Case[] = [
  // ---- a faulty caller, before the noted entry
  {
    name: 'the caller hands the new device another phone\'s first word', trace: 'stranger-second', at: 'L.hear:T.c1',
    tamper: (pw) => { let done = false; pw.L.taker = over(pw.L.taker, { hear: (t: Taker) => (g: any, c: any) => { const swap = !done; done = true; return t.hear(swap ? pw.E.inner.greet(g.to) : g, c) } }) },
    wrong: (got, want) => got.calls[0] === 'L hears E.c1' && want.calls[0] === 'L hears T.c1',
  },
  {
    name: 'the answer is lost on its way to the phone', trace: 'paired-answers-and-logs-in', at: 'T.bound:c1',
    tamper: (pw) => { pw.T.giver = over(pw.T.giver, { bound: (t: Giver) => (_a: any, c: any) => t.bound(null, c) }) },
    wrong: (got) => got.outcome === 'not-an-answer' && got.calls[0] === 'T is handed the answer to T.?: bound to ?',
  },
  {
    name: 'the package is changed on its way', trace: 'paired-answers-and-logs-in', at: 'L.take:T.c1',
    tamper: (pw) => { pw.L.taker = over(pw.L.taker, { take: (t: Taker) => (s: any, c: any) => { const b = Buffer.from(s.ct, 'base64url'); b[0]! ^= 1; return t.take({ ...s, ct: b.toString('base64url') }, c) } }) },
    wrong: (got) => got.outcome === 'unreadable' && got.calls[0] === 'L is handed the package of ?',
  },
  {
    name: 'the report is changed on its way', trace: 'paired-answers-and-logs-in', at: 'T.learn',
    tamper: (pw) => { pw.T.giver = over(pw.T.giver, { learn: (t: Giver) => (r: any) => t.learn({ ...r, proof: 'AAAA' }) }) },
    wrong: (got, want) => got.outcome === 'refused' && want.outcome === 'confirmed',
  },
  {
    name: 'the caller hands the phone the answer to its earlier attempt', trace: 'the-code-runs-out', at: 'T.bound:c3',
    tamper: (pw) => { let first: unknown; pw.T.giver = over(pw.T.giver, { bound: (t: Giver) => (a: any, c: any) => { first ??= a; return t.bound(first, c) } }) },
    wrong: (got, want) => got.calls[0] === 'T is handed the answer to T.c2: bound to T.c2' && want.calls[0] === 'T is handed the answer to T.c3: bound to T.c3' && got.after.T.shows.c3 === 'scanned',
  },
  // ---- a faulty part, behind the note
  {
    name: 'the new device asks the human under another name than the package carries', trace: 'paired-answers-and-logs-in', at: 'L.take:T.c1',
    tamper: (pw) => { pw.L.inner = over(pw.L.inner, { asks: (t: Taker) => async () => { const a = await t.asks(); return a === null ? null : { ...a, as: 'Eve' } } }) },
    wrong: (got, want) => got.after.L.asks?.as === 'Eve' && got.after.L.asks.of === 'T' && want.after.L.asks?.as === 'Ada',
  },
  {
    name: 'the new device asks with another value than it shows', trace: 'paired-answers-and-logs-in', at: 'L.take:T.c1',
    tamper: (pw) => { pw.L.inner = over(pw.L.inner, { asks: (t: Taker) => async () => { const a = await t.asks(); return a === null ? null : { ...a, value: '000 000' } } }) },
    wrong: (got) => got.outcome === 'taken: the new device asks with another value than it shows',
  },
  {
    name: 'the phone packs a line with another text', trace: 'paired-answers-and-logs-in', at: 'L.start',
    tamper: (pw) => { const real = pw.everything; pw.everything = async (D) => { const all = await real(D); return { ...all, app: { ...all.app, conversation: all.app.conversation.map(([id, l]) => [id, { ...l, text: 'another text' }]) } } } },
    wrong: (got, want) => got.after.L.device!.lines[0] === 'm1: "another text" at m1' && want.after.L.device!.lines[0] === 'm1',
  },
  {
    name: 'the phone packs a read mark a little later', trace: 'paired-answers-and-logs-in', at: 'L.start',
    tamper: (pw) => { const real = pw.everything; pw.everything = async (D) => { const all = await real(D); return { ...all, app: { ...all.app, mark: all.app.mark! + 123 } } } },
    wrong: (got, want) => String(got.after.L.device!.mark).startsWith('? (') && want.after.L.device!.mark === 'm1',
  },
  {
    name: 'the following device holds back something its holder did not hand out', trace: 'following-device', at: 'L.wake',
    tamper: (pw) => { const real = pw.follow.sorted; pw.follow.sorted = (outbound) => { const s = real(outbound); return { give: s.give, held: s.held.map((h) => ({ ...h })) } } },
    wrong: (got) => got.calls[0] === 'L holds back ? (not what its holder handed out)' && got.outcome.includes('is neither given nor held back'),
  },
  {
    name: 'the new device binds itself to every first word', trace: 'stranger-first', at: 'L.hear:T.c1',
    tamper: (pw) => { pw.L.inner = over(pw.L.inner, { hear: (t: Taker) => (g: any, c: any) => { const d = pw.L.disk.read(); if (d.code !== null) { d.code.bound = null; pw.L.disk.write(d) } return t.hear(g, c) } }) },
    wrong: (got, want) => got.calls[1] === 'L answers T.c1: bound to T.c1' && want.calls[1] === 'L answers T.c1: bound to E.c1',
  },
  {
    name: 'the phone shows a value before the device is bound to it', trace: 'stranger-first', at: 'E.scan:c1',
    tamper: (pw) => { pw.E.inner = over(pw.E.inner, { value: () => async (id: string) => { const a = pw.E.disk.read().attempts[id]; return a === undefined ? null : comparison(a.text, a.key) } }) },
    wrong: (got, want) => got.after.E.values.includes('c1') && !want.after.E.values.includes('c1'),
  },
  {
    name: 'the phone releases for a device that is bound to another phone', trace: 'stranger-first', at: 'T.release:c1',
    tamper: (pw) => { pw.T.inner = over(pw.T.inner, { release: (t: Giver) => (id: string, c: any) => { const d = pw.T.disk.read(); d.attempts[id]!.stage = 'bound'; pw.T.disk.write(d); return t.release(id, c) } }) },
    wrong: (got, want) => got.outcome === 'released' && want.outcome === 'not-bound',
  },
  {
    name: 'the new device takes a package after the end of its code', trace: 'the-code-runs-out', at: 'L.take:T.c3',
    tamper: (pw) => { pw.L.inner = over(pw.L.inner, { take: (t: Taker) => (s: any) => t.take(s, () => 0) }) },
    wrong: (got, want) => got.outcome === 'taken' && want.outcome === 'expired',
  },
  {
    name: 'the phone packs again what it holds now', trace: 'twice-and-again', at: 'L.start',
    tamper: (pw) => { pw.T.inner = over(pw.T.inner, { pack: (t: Giver) => (id: string, read: any) => { const d = pw.T.disk.read(); if (d.attempts[id]!.sealed !== null) { d.attempts[id]!.sealed = null; d.attempts[id]!.stage = 'admitted'; pw.T.disk.write(d) } return t.pack(id, read) } }) },
    wrong: (got, want) => got.after.L.device!.inbox.includes('m1') && !want.after.L.device!.inbox.includes('m1'),
  },
  {
    name: 'the new device is a device before the human said yes', trace: 'nothing-before-the-yes', at: 'L.start', nth: 2,
    tamper: (pw) => { pw.L.inner = over(pw.L.inner, { confirmed: () => () => { const p = pw.L.disk.read().pending; return p === null ? null : { id: p.id, device: (pw.T.disk.read().attempts[p.id]!.code.device), bundle: p.bundle } } }) },
    wrong: (got, want) => got.outcome === 'started' && want.outcome === 'nothing',
  },
  {
    name: 'the phone\'s entry admits another device\'s key', trace: 'paired-answers-and-logs-in', at: 'T.admit:c1',
    tamper: (pw) => { const D = pw.w.T.D, real = D.noteAdmitted.bind(D); D.noteAdmitted = (_device, attempt) => real('another-key', attempt) },
    wrong: (got, want) => got.after.T.device.entries.includes('T.admitted: admitted ? by c1') && want.after.T.device.entries.includes('T.admitted: admitted L by c1'),
  },
  {
    name: 'the new device starts although the log it was handed does not admit its key', trace: 'paired-answers-and-logs-in', at: 'L.start',
    tamper: (pw) => { const real = pw.everything; pw.everything = async (D) => { const all = await real(D); return { ...all, log: all.log.filter((e) => e.body.kind !== 'admitted'), applied: all.applied.filter((id) => id !== 'T.admitted') } } },
    wrong: (got, want) => got.outcome === 'not-admitted' && got.after.L.device === null && want.outcome === 'started',
  },
  {
    name: 'the process that runs again finds a log that does not admit its key, and says so', trace: 'ends-and-restarts', at: 'L.restart', nth: 4,
    tamper: (pw) => { const real = pw.everything; pw.everything = async (D) => { const all = await real(D); return { ...all, log: all.log.filter((e) => e.body.kind !== 'admitted'), applied: all.applied.filter((id) => id !== 'T.admitted') } } },
    wrong: (got, want) => got.outcome === 'not-admitted' && got.after.L.imports === 0 && got.after.L.device === null && want.outcome === 'started' && want.after.L.imports === 1,
  },
  {
    name: 'a package handed on says it is for another attempt', trace: 'the-code-runs-out', at: 'L.take:T.c3',
    tamper: (pw) => { pw.L.taker = over(pw.L.taker, { take: (t: Taker) => (s: any, c: any) => t.take({ ...s, to: 'another' }, c) }) },
    wrong: (got, want) => got.outcome === 'not-for-this-code' && got.calls[0] === 'L is handed the package of ?' && want.calls[0] === 'L is handed the package of T.c3',
  },
  {
    name: 'the start writes the store only when the process runs again', trace: 'start-interrupted', at: 'L.start!',
    tamper: (pw) => { const inner: any = pw.w.L.inner, commit = inner.commit.bind(inner); let held = true; inner.commit = async (v: any, next: any) => { if (held && next?.register?.community != null) { held = false; return { ok: true, version: v } } return commit(v, next) } },
    wrong: (got, want) => got.after.L.imports === 0 && want.after.L.imports === 1,
  },
  {
    name: 'the phone reads its conversation out of what it packs', trace: 'paired-answers-and-logs-in', at: 'L.start',
    tamper: (pw) => { const real = pw.everything; pw.everything = async (D) => { const all = await real(D); return { ...all, app: { ...all.app, conversation: [] } } } },
    wrong: (got, want) => got.after.L.device!.lines.length === 0 && want.after.L.device!.lines.length === 1,
  },
  {
    name: 'what was applied is not handed over', trace: 'paired-answers-and-logs-in', at: 'L.start',
    tamper: (pw) => { const real = pw.everything; pw.everything = async (D) => { const all = await real(D); return { ...all, applied: all.applied.filter((id) => id !== 'T.read') } } },
    wrong: (got, want) => got.after.L.device!.open.includes('T.read') && want.after.L.device!.open.length === 0,
  },
  {
    name: 'the following device gives the carrier everything', trace: 'following-device', at: 'L.wake',
    tamper: (pw) => { pw.follow.sorted = (outbound) => ({ give: outbound, held: [] }) },
    wrong: (got, want) => got.calls.includes('L gives the carrier anchor-mapping/0.3') && want.calls.includes('L holds back anchor-mapping/0.3') && !text(want).includes('L gives the carrier'),
  },
  {
    name: 'nothing is closed on the following device', trace: 'following-device', at: 'L.locked:show',
    tamper: (pw) => { pw.follow.following = (h) => h },
    wrong: (got, want) => got.outcome.startsWith('not locked') && want.outcome === 'locked',
  },
  {
    name: 'the following device closes its entries and writes all the same', trace: 'following-device', at: 'L.locked:setProfile',
    tamper: (pw) => { const real = pw.follow.following; pw.follow.following = (h) => over(real(h), { setProfile: () => async (...args: any[]) => { await h.setProfile(...args); return { ok: false, code: 'following-device' } } }) },
    wrong: (got, want) => got.outcome === 'locked: the store changed' && want.outcome === 'locked',
  },
]
