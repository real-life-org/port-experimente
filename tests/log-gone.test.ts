// @ts-nocheck
// A document whose content is gone for good: a device gives the entry up, and the line goes on
// (src/lab/log-foundation/ENCOUNTER.md, "A content that is gone for good").
import { describe, expect, test } from 'vitest'
import { copy, genesis, replica, write } from '../src/lab/log-foundation/graph'
import { catchUp, fetchContents } from '../src/lab/log-foundation/exchange'
import { devices, mayServe } from '../src/lab/log-foundation/rules'
import { act, applyOpen, device, engine, giveUp, lost, retake, short, take, verdicts } from '../src/lab/log-foundation/encounter'

let clock = Date.parse('2026-10-15T09:00:00Z')
const tick = () => (clock += 10_000)
let seeds = 120
let acts = 0
const party = (as) => ({ as, gate: mayServe })
const texts = async (d) => (await d.e.h.inbox()).map((m) => m.text)
const cardOf = (r) => r.events.find((e) => e.type === 'encounter.shown').card
const entriesOnly = (to, from) => catchUp(to.r, from.r, 50, [], party(to.key))
async function sync (to, from) {
  for (let i = 0; i < 2; i++) { catchUp(to.r, from.r, 50, [], party(to.key)); fetchContents(to.r, from.r, party(to.key)) }
  return applyOpen(to)
}
function differences (a, b, path = 'state', out = []) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], path + '.' + k, out) } else out.push(path)
  return out
}
const same = async (x, y) => differences(await x.e.read(), await y.e.read())
async function carry (d, B, toB) {
  for (let round = 0; round < 30 && toB.length; round++) {
    const toA = []
    for (const o of toB) {
      const got = await B.h.receive(o.envelope, tick())
      toA.push(...(got.outbound ?? []))
      const p = (await B.h.prompts()).find((x) => x.kind === 'encounter-confirm')
      if (p) toA.push(...(await B.h.decide(p.id, 'accept', { when: tick(), actId: 'b-decide-' + (++acts) })).outbound)
    }
    toA.push(...(await B.h.resume(tick())).outbound)
    toB = []
    for (const o of toA) toB.push(...(await take(d, o.envelope, o.type)).outbound)
  }
}
/** A person with three devices that met a friend on the first; all three have applied the encounter. Then the
 *  friend writes, the first device takes the message in, and the other two get the entry without its content. */
async function oneCopy () {
  const seed = ++seeds
  const base = replica(genesis('founder', 'person', { founder: 'founder' }))
  write(base, 'founder', 'admit', { device: 'dev-1', caps: ['write', 'manage'] })
  write(base, 'founder', 'admit', { device: 'dev-2', caps: ['write'] })
  write(base, 'founder', 'admit', { device: 'dev-3', caps: ['write'] })
  const [one, two, three] = await Promise.all(['dev-1', 'dev-2', 'dev-3'].map((k) => device(k, copy(base), seed, tick)))
  const B = await engine(++seeds)
  await B.h.foundPersonalCommunity({ name: 'Bea' }, { when: tick(), actId: 'found' })
  await act(one, { act: 'found', name: 'Al' })
  const shown = await B.h.show({ when: tick(), actId: 'b-show-' + (++acts), name: 'Bea' })
  await carry(one, B, (await act(one, { act: 'scan', card: cardOf(shown), name: 'Al' })).outbound)
  await sync(two, one); await sync(three, one)
  const says = async (text) => (await B.h.sendMessage((await B.h.contacts())[0].id, text, { when: tick(), actId: 'bm' + (++acts) })).outbound[0]
  const once = await says('once')
  const took = await take(one, once.envelope, once.type)
  expect(took.disposition).toBe('unique')
  entriesOnly(two, one); entriesOnly(three, one)
  const missing = devices(two.r).replay.at(-1).id
  await applyOpen(two); await applyOpen(three)
  expect([two.waits, three.waits]).toEqual([missing, missing])
  return { one, two, three, B, once, missing, says, receipt: took.outbound }
}
/** the first device is lost with the only copy: the person removes it */
const loses = (w) => { write(w.two.r, 'founder', 'remove', { device: 'dev-1' }) }

describe('a document whose content is gone for good', () => {
  test('the only copy went with a lost device: a device that stays gives the entry up, and the line goes on on every device that stays. What the person did meanwhile runs, the devices hold the same, and each can say that a document was lost, of which kind and when', async () => {
    const w = await oneCopy()
    loses(w)
    const waited = await act(w.two, { act: 'show', name: 'Al' })
    expect([waited.result.code, waited.result.waitsFor]).toEqual(['waiting', w.missing])
    await sync(w.three, w.two)
    expect(w.three.waits).toBe(w.missing)
    expect((await giveUp(w.two, w.missing)).result).toBe('given up')
    expect([w.two.waits, w.two.results[waited.result.entry].ok]).toEqual([undefined, true])
    await sync(w.three, w.two)
    expect([w.three.waits, w.three.restarted, w.two.restarted]).toEqual([undefined, 0, 0])
    expect(verdicts(w.three)).toEqual(verdicts(w.two))
    expect(await same(w.two, w.three)).toEqual([])
    expect([await texts(w.two), await texts(w.three)]).toEqual([[], []])
    const told = lost(w.two)
    expect(told).toEqual(lost(w.three))
    expect(told.map((x) => [x.entry, x.type, Number.isSafeInteger(x.when)])).toEqual([[w.missing, 'message/0.1', true]])
    expect(devices(w.two.r).judged.find((j) => j.id === w.missing).effect).toBe('no effect: given up, its content is gone')
    // (and a later document of the same friend is taken in as ever)
    const twice = await w.says('twice')
    expect((await take(w.three, twice.envelope, twice.type)).disposition).toBe('unique')
    await sync(w.two, w.three)
    expect([await texts(w.two), await texts(w.three)]).toEqual([['twice'], ['twice']])
  }, 120_000)

  test('giving up is refused where it has no ground: the device has the content, the entry is no document that counts, the device was removed. In the log, a giving up that names an act, an entry its writer had not seen, or carries a content has no effect, and the line still waits', async () => {
    const w = await oneCopy()
    expect((await giveUp(w.one, w.missing)).result).toBe('the content is here')
    const anAct = devices(w.two.r).replay.find((e) => e.kind === 'act').id
    expect((await giveUp(w.two, anAct)).result).toBe('no document that counts')
    expect((await giveUp(w.two, 'no entry')).result).toBe('no document that counts')
    expect(devices(w.two.r).judged.some((j) => j.kind === 'gone')).toBe(false)
    // by hand, past the device's own check
    const judgedOf = (r, e) => devices(r).judged.find((j) => j.id === e.id).effect
    const r = copy(w.two.r)
    expect(judgedOf(r, write(r, 'dev-2', 'gone', { entry: anAct, when: tick() }))).toBe('no effect: names no document taken in before it')
    expect(judgedOf(r, write(r, 'dev-2', 'gone', { entry: w.missing, when: tick() }, ['a content']))).toBe('no effect: not the form of its kind')
    expect(judgedOf(r, write(r, 'dev-2', 'gone', { entry: w.missing }))).toBe('no effect: not the form of its kind')
    expect(judgedOf(r, write(r, 'stranger', 'gone', { entry: w.missing, when: tick() }))).toBe('no effect: its writer may not write at this place')
    // (an entry its writer had not seen: the third device takes a document in, the second names it without having it)
    const other = await w.says('other')
    const three = copy(w.three.r)
    const unseen = write(three, 'dev-3', 'took', { type: 'message/0.1', when: tick() }, [JSON.stringify(other.envelope)])
    const blind = write(r, 'dev-2', 'gone', { entry: unseen.id, when: tick() })
    catchUp(r, three, 50, [], party('dev-2'))
    expect(judgedOf(r, blind)).toBe('no effect: names no document taken in before it')
    expect(devices(r).given).toEqual([])
    expect(devices(r).replay.some((e) => e.id === w.missing)).toBe(true)
    // a removed device
    loses(w)
    await sync(w.three, w.two)
    write(w.three.r, 'founder', 'remove', { device: 'dev-2' })
    w.two.r = copy(w.three.r)                                 // (the removed device has seen its removal)
    expect((await giveUp(w.two, w.missing)).result).toBe('no effect: its writer was removed before it')
    expect(w.three.waits).toBe(w.missing)
  }, 120_000)

  test('the document comes again from the carrier after it was given up: it is taken in as a new entry at the end of the line, every device shows it, and nothing is told as lost any more', async () => {
    const w = await oneCopy()
    loses(w)
    await giveUp(w.two, w.missing)
    const later = await w.says('later')
    await take(w.two, later.envelope, later.type)
    await sync(w.three, w.two)
    expect(lost(w.three).length).toBe(1)
    const again = await take(w.three, w.once.envelope, w.once.type)
    expect(again.disposition).toBe('unique')
    await sync(w.two, w.three)
    expect([devices(w.two.r).replay.at(-1).kind, devices(w.two.r).replay.at(-1).content[0]]).toEqual(['took', devices(w.two.r).given[0].content[0]])
    expect([await texts(w.two), await texts(w.three)]).toEqual([['once', 'later'], ['once', 'later']])
    expect(await same(w.two, w.three)).toEqual([])
    expect([lost(w.two), lost(w.three)]).toEqual([[], []])
  }, 120_000)

  test('the device with the copy was only away: it had run the document, sees that the entry was given up, starts its holder over without it and takes the document in again at the end. All three devices then hold the same and show the message', async () => {
    const w = await oneCopy()
    await giveUp(w.two, w.missing)
    const later = await w.says('later')
    await take(w.two, later.envelope, later.type)
    await sync(w.three, w.two)
    expect(await texts(w.one)).toEqual(['once'])
    await sync(w.one, w.two)
    expect([w.one.restarted, await texts(w.one)]).toEqual([1, ['later']])
    expect((await retake(w.one)).taken).toBe(1)
    await sync(w.two, w.one); await sync(w.three, w.one)
    expect((await retake(w.two)).taken).toBe(0)
    for (const d of [w.one, w.two, w.three]) expect(await texts(d), d.key).toEqual(['once', 'later'])
    expect(verdicts(w.two)).toEqual(verdicts(w.one))
    expect([await same(w.one, w.two), await same(w.two, w.three)]).toEqual([[], []])
    expect([w.two.restarted, w.three.restarted, lost(w.one)]).toEqual([0, 0, []])
  }, 120_000)

  test('a giving up written beside the removal of its writer falls like any entry: the document counts again and the line waits again, until a device that stays gives it up', async () => {
    const w = await oneCopy()
    loses(w)
    await sync(w.three, w.two)
    await giveUp(w.two, w.missing)
    write(w.three.r, 'founder', 'remove', { device: 'dev-2' })      // beside the giving up
    await sync(w.three, w.two)
    expect(devices(w.three.r).fallen.map((e) => e.kind)).toEqual(['gone'])
    expect([devices(w.three.r).given, w.three.waits]).toEqual([[], w.missing])
    expect((await giveUp(w.three, w.missing)).result).toBe('given up')
    const shown = await act(w.three, { act: 'show', name: 'Al' })
    expect([w.three.waits, shown.result.ok]).toEqual([undefined, true])
  }, 120_000)

  test('whether the document comes again by itself hangs on the receipt: where the lost device had not acknowledged it, the friend\'s holder offers it again, sealed anew, and a device that stays takes it in (the log still tells the old entry as lost); where the receipt went out, the friend\'s holder offers nothing more, and nothing tells the friend', async () => {
    const offered = async (w) => (await w.B.h.resume(tick() + 60_000)).outbound.filter((o) => short(o.type) === 'message/0.1')
    const open = await oneCopy()
    loses(open)
    await giveUp(open.two, open.missing)
    const again = await offered(open)
    expect(again.length).toBe(1)
    // (the friend's holder seals it anew: it is another envelope, and so another content by its name)
    expect(JSON.stringify(again[0].envelope)).not.toBe(JSON.stringify(open.once.envelope))
    expect((await take(open.two, again[0].envelope, again[0].type)).disposition).toBe('unique')
    await sync(open.three, open.two)
    expect([await texts(open.two), await texts(open.three)]).toEqual([['once'], ['once']])
    // (the log does not see that this is the document that was given up: it still tells it as lost)
    expect(lost(open.two).map((x) => x.entry)).toEqual([open.missing])

    const acked = await oneCopy()
    expect(acked.receipt.length).toBeGreaterThan(0)
    expect(new Set(acked.receipt.map((o) => short(o.type)))).toEqual(new Set(['delivery-ack/0.1']))
    for (const o of acked.receipt) await acked.B.h.receive(o.envelope, tick())
    loses(acked)
    await giveUp(acked.two, acked.missing)
    expect(await offered(acked)).toEqual([])
    expect([await texts(acked.two), lost(acked.two).length]).toEqual([[], 1])
  }, 120_000)

  test('named as a limit, with concurrency: a device that stays went on behind a giving up that then falls, and the content comes after all. The document is run behind what the device did meanwhile; a device that runs the same log from the start runs it before', async () => {
    const w = await oneCopy()
    await giveUp(w.two, w.missing)
    await sync(w.three, w.two)
    const later = await w.says('later')
    await take(w.three, later.envelope, later.type)
    write(w.one.r, 'founder', 'remove', { device: 'dev-2' })        // beside the giving up
    await sync(w.three, w.one)
    expect([devices(w.three.r).given, w.three.waits, w.three.restarted]).toEqual([[], undefined, 0])
    const order = devices(w.three.r).replay.map((e) => e.id)
    const ran = w.three.applied.filter((id) => order.includes(id))
    expect(ran).not.toEqual(order)
    expect([...ran].sort()).toEqual([...order].sort())
    const fresh = await device('dev-3', copy(w.three.r), w.three.seed, tick)
    await applyOpen(fresh)
    expect(fresh.applied).toEqual(order)
    expect([await texts(w.three), await texts(fresh)]).toEqual([['once', 'later'], ['once', 'later']])
    expect((await same(w.three, fresh)).length).toBeGreaterThan(0)
  }, 120_000)
})
