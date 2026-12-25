// @ts-nocheck
// Replaying from a log per relation (src/lab/log-many/STRANDS.md): what orders the entries of different logs?
import { appendFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { engine, short } from '../src/lab/log-foundation/encounter'
import { PERSONAL, act, actIn, device, differences, replay, replayIn, split, stateIn, stateOf, took, tookIn } from '../src/lab/log-many/strands'

const LOG = process.env.STRANDS_LOG
const out = (...a) => { if (LOG) appendFileSync(LOG, a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n') }

let clock = Date.parse('2026-10-15T09:00:00Z')
let stands = false
const tick = () => (stands ? clock : (clock += 10_000))
let seeds = 120
let acts = 0
async function friend (name) {
  const e = await engine(++seeds)
  await e.h.foundPersonalCommunity({ name }, { when: tick(), actId: 'found' })
  return { ...e, name }
}
const cardOf = (r) => r.events.find((e) => e.type === 'encounter.shown').card

/** the two kinds of device behind one face: one holder for all logs, or a holder for each relation */
const whole = (d) => ({ d, act: (n, a) => act(d, n, a), took: (n, env, type) => took(d, n, env, type), holder: () => d.d.e.h })
const parted = (d) => ({ d, act: (n, a) => actIn(d, n, a), took: (n, env, type) => tookIn(d, n, env, type), holder: (n) => d.holders[n].e.h })

/** carries between the device and a friend until nothing moves; what the device takes in goes to the log named */
async function carry (P, name, B, toB) {
  for (let round = 0; round < 30 && toB.length; round++) {
    const toA = []
    for (const o of toB) {
      toA.push(...((await B.h.receive(o.envelope, tick())).outbound ?? []))
      const p = (await B.h.prompts()).find((x) => x.kind === 'encounter-confirm')
      if (p) toA.push(...(await B.h.decide(p.id, 'accept', { when: tick(), actId: 'f-decide-' + (++acts) })).outbound)
    }
    toA.push(...(await B.h.resume(tick())).outbound)
    toB = []
    for (const o of toA) toB.push(...(await P.took(name, o.envelope, o.type)).outbound)
  }
}
/** the person scans the friend's card; all of it in the log of that relation */
async function scans (P, name, B) {
  const shown = await B.h.show({ when: tick(), actId: 'f-show-' + (++acts), name: B.name })
  await carry(P, name, B, (await P.act(name, { act: 'scan', card: cardOf(shown), name: 'Al' })).outbound)
}
/** the person shows a card, the friend scans it, the person accepts; the card stands in the log of the relation
 *  that comes of it */
async function shows (P, name, B) {
  const shown = await P.act(name, { act: 'show', name: 'Al' })
  const sc = await B.h.scan(cardOf(shown.result), { when: tick(), actId: 'f-scan-' + (++acts), name: B.name })
  const toB = []
  for (const o of sc.outbound) toB.push(...(await P.took(name, o.envelope, o.type)).outbound)
  const p = (await P.holder(name).prompts()).find((x) => x.kind === 'encounter-confirm')
  toB.push(...(await P.act(name, { act: 'decide', prompt: p.id, choice: 'accept' })).outbound)
  await carry(P, name, B, toB)
}
const contactOf = async (P, name, B) => (await P.holder(name).contacts()).find((c) => c.displayName === B.name)
/** the person writes to the friend, the friend answers; all of it in the log of that relation */
async function talks (P, name, B) {
  const m = await P.act(name, { act: 'message', contact: (await contactOf(P, name, B)).id, text: `to ${name} ${++acts}` })
  // (what the friend makes of the message itself, the first to go out; with it go repeats of earlier documents, also
  // ones for the other friend, which are handed over and not looked at)
  let taken = 'not sent'
  for (const o of m.outbound) { const got = (await B.h.receive(o.envelope, tick())).disposition; if (taken === 'not sent' && short(o.type).startsWith('message/')) taken = got }
  const back = await B.h.sendMessage((await B.h.contacts())[0].id, `from ${name} ${acts}`, { when: tick(), actId: 'f-msg-' + acts })
  for (const o of back.outbound) await P.took(name, o.envelope, o.type)
  return taken
}
const answer = (r) => r?.disposition ?? (r?.ok === false ? 'refused ' + r.code : 'done')
/** what each entry of one log came to on a device */
const cameTo = (dv, results, name) => Object.values(dv.logs[name].accepted).filter((e) => e.prev.length > 0).map((e) => `${e.kind} ${e.body.type ?? e.body.act}: ${answer(results[e.id])}`)
const shown = async (h) => Object.fromEntries((await h.contacts()).map((c) => [c.displayName, c.verification]))

/** One holder: founds, meets Bea, meets Cy, talks with both. `apart`: all of Bea before anything of Cy. `back`:
 *  the device's clock is set back by that much after Bea was met. `still`: all clocks stand. */
async function story ({ apart = false, back = 0, still = false } = {}) {
  const seed = ++seeds
  let off = 0
  const now = () => tick() - off
  const one = await device('dev-1', seed, now)
  const P = whole(one)
  const Bea = await friend('Bea'), Cy = await friend('Cy')
  // (`still`: from here on every clock stands, the device's and the friends': every entry carries the same time)
  stands = still
  try {
  await P.act(PERSONAL, { act: 'found', name: 'Al' })
  await scans(P, 'bea', Bea)
  if (apart) { await talks(P, 'bea', Bea); await talks(P, 'bea', Bea) }
  off = back
  await scans(P, 'cy', Cy)
  for (let n = 0; n < 2; n++) { if (!apart) await talks(P, 'bea', Bea); await talks(P, 'cy', Cy) }
  } finally { stands = false }
  // (the run is the one meant only if the acting device itself came out right)
  expect(await shown(one.d.e.h)).toEqual({ Bea: 'mutual', Cy: 'mutual' })
  expect(Object.values(one.d.results).map(answer).filter((x) => x.startsWith('refused') || x === 'failed')).toEqual([])
  return { seed, one, Bea, Cy }
}
/** a second device with an empty holder applies the logs of the first (all, or those in `has`); what is observed */
async function second (s, sequence, has) {
  const two = await device('dev-2', s.seed, () => tick())
  await replay(two, s.one, sequence, has)
  const diff = differences(await stateOf(s.one), await stateOf(two))
  const turned = (name) => { if (!two.logs[name]) return ['not there']; const [a, b] = [cameTo(s.one, s.one.d.results, name), cameTo(two, two.d.results, name)]; return a.map((x, i) => x === b[i] ? null : `${x} -> ${b[i].split(': ')[1]}`).filter(Boolean) }
  // three outcomes: the same holder, another holder, or not determined (the second device did not apply every entry)
  const outcome = two.applied.length !== s.one.applied.length ? 'not determined' : diff.length === 0 ? 'same' : 'differs'
  const o = { outcome, shown: await shown(two.d.e.h), bea: turned('bea'), cy: turned('cy'), parts: [...new Set(diff.map((x) => x.split('.')[1]))].sort() }
  out(JSON.stringify(sequence), o)
  return { two, ...o }
}
const receipts = (turned) => turned.length > 0 && turned.every((x) => /^took delivery-ack\/0\.1: (unique|duplicate-known) -> failed$/.test(x))
const BY_TIME = 'by the time of the entries', BY_COUNT = 'by the count of the device', BY_BOTH = 'by the time, and by the count where the time is the same'

describe('one holder, a log for each relation, one acting device, nothing at the same time', () => {
  test('the relations interleave in time; a second device applies all entries by their time, by the count the acting device gave them, or by both: the same holder', async () => {
    const s = await story()
    for (const seq of [BY_TIME, BY_COUNT, BY_BOTH]) {
      const r = await second(s, seq)
      expect([seq, r.outcome, r.parts]).toEqual([seq, 'same', []])
      expect(await talks(whole(r.two), 'cy', s.Cy)).toBe('unique')
    }
  }, 120_000)

  test('the relations interleave in time; a second device applies one log after the other: another holder. The relation applied last shows as `outgoing`, the receipts of its friend are refused; it can still write', async () => {
    const s = await story()
    const first = await second(s, [PERSONAL, 'bea', 'cy'])
    expect(first.outcome).toBe('differs')
    expect(first.shown).toEqual({ Bea: 'mutual', Cy: 'outgoing' })
    expect(first.bea).toEqual([])
    expect(receipts(first.cy)).toBe(true)
    expect(await talks(whole(first.two), 'cy', s.Cy)).toBe('unique')
    const other = await second(s, [PERSONAL, 'cy', 'bea'])
    expect(other.outcome).toBe('differs')
    expect(other.shown).toEqual({ Bea: 'outgoing', Cy: 'mutual' })
    // (the relation applied first is not as on the acting device either: there Cy was met by a holder that knew Bea)
    expect(receipts(other.cy)).toBe(true)
    expect(receipts(other.bea)).toBe(true)
  }, 120_000)

  test('control: all of one relation lies before the other in time. One log after the other in that order: the same holder. In the other order: another holder. With the personal log not first: another holder', async () => {
    const s = await story({ apart: true })
    const inOrder = await second(s, [PERSONAL, 'bea', 'cy'])
    expect([inOrder.outcome, inOrder.parts]).toEqual(['same', []])
    const turnedRound = await second(s, [PERSONAL, 'cy', 'bea'])
    expect(turnedRound.outcome).toBe('differs')
    expect(turnedRound.shown).toEqual({ Bea: 'outgoing', Cy: 'mutual' })
    const late = await second(s, ['bea', PERSONAL, 'cy'])
    expect(late.outcome).toBe('differs')
    expect(late.shown).toEqual({ Bea: 'mutual', Cy: 'mutual' })
    expect(late.parts).toContain('register')
  }, 120_000)

  test('the acting device\'s clock is set back five minutes between the two encounters: by the time of the entries another holder (receipts refused), by the count of the device the same', async () => {
    const s = await story({ back: 5 * 60_000 })
    const byTime = await second(s, BY_TIME)
    expect(byTime.outcome).toBe('differs')
    expect(byTime.shown).toEqual({ Bea: 'mutual', Cy: 'mutual' })
    expect(receipts(byTime.cy)).toBe(true)
    // (the count only decides between entries of the same time: it does not help here)
    const byBoth = await second(s, BY_BOTH)
    expect([byBoth.outcome, receipts(byBoth.cy)]).toEqual(['differs', true])
    const byCount = await second(s, BY_COUNT)
    expect([byCount.outcome, byCount.parts]).toEqual(['same', []])
  }, 120_000)

  test('the clock is set back two hours: by the time of the entries the second device does not get the second contact at all (the scan is refused), by the count of the device the same holder', async () => {
    const s = await story({ back: 2 * 3600_000 })
    const byTime = await second(s, BY_TIME)
    expect(byTime.outcome).toBe('differs')
    expect(byTime.shown).toEqual({ Bea: 'mutual' })
    expect(byTime.cy[0]).toBe('act scan: done -> refused stale-issuance')
    const byBoth = await second(s, BY_BOTH)
    expect([byBoth.outcome, byBoth.shown]).toEqual(['differs', { Bea: 'mutual' }])
    const byCount = await second(s, BY_COUNT)
    expect([byCount.outcome, byCount.parts]).toEqual(['same', []])
  }, 120_000)

  test('all clocks stand, every entry carries the same time: by the time of the entries another holder (both contacts confirmed); by the count of the device, and by the time with the count between equal times, the same', async () => {
    const s = await story({ still: true })
    const byTime = await second(s, BY_TIME)
    expect(byTime.outcome).toBe('differs')
    expect(byTime.shown).toEqual({ Bea: 'mutual', Cy: 'mutual' })
    expect(byTime.parts).toEqual(['acts'])
    const byBoth = await second(s, BY_BOTH)
    expect([byBoth.outcome, byBoth.parts]).toEqual(['same', []])
    const byCount = await second(s, BY_COUNT)
    expect([byCount.outcome, byCount.parts]).toEqual(['same', []])
  }, 120_000)

  test('an explicit sequence names every log the device has exactly once: a name twice, a name missing and a name it has not are refused before anything is applied', async () => {
    const s = await story()
    for (const seq of [[PERSONAL, 'bea', 'bea'], [PERSONAL, 'bea'], [PERSONAL, 'bea', 'cy', 'cy'], [PERSONAL, 'bea', 'dee']]) {
      const two = await device('dev-2', s.seed, () => tick())
      await expect(replay(two, s.one, seq)).rejects.toThrow('names every log the device has once')
      expect(two.applied).toEqual([])
    }
    // (a device that got only some of the logs names those)
    const two = await device('dev-2', s.seed, () => tick())
    await replay(two, s.one, [PERSONAL, 'bea'], [PERSONAL, 'bea'])
    expect(two.applied.length).toBeGreaterThan(0)
    await expect(replay(await device('dev-3', s.seed, () => tick()), s.one, [PERSONAL, 'bea', 'cy'], [PERSONAL, 'bea'])).rejects.toThrow('names every log the device has once')
  }, 120_000)

  test('a second device that has not got one of the logs: not determined, whatever the order', async () => {
    const s = await story()
    for (const seq of [BY_TIME, BY_COUNT, [PERSONAL, 'bea']]) {
      const r = await second(s, seq, [PERSONAL, 'bea'])
      expect([seq, r.outcome]).toEqual([seq, 'not determined'])
      expect(r.cy).toEqual(['not there'])
    }
  }, 120_000)
})

/** A holder for each relation: founds, meets Bea and Cy (the person scans, or shows), talks with both in turns */
async function partedStory (how) {
  const seed = ++seeds
  const one = split('dev-1', seed, () => tick())
  const P = parted(one)
  const Bea = await friend('Bea'), Cy = await friend('Cy')
  await P.act(PERSONAL, { act: 'found', name: 'Al' })
  await how(P, 'bea', Bea); await how(P, 'cy', Cy)
  for (let n = 0; n < 2; n++) { expect(await talks(P, 'bea', Bea)).toBe('unique'); expect(await talks(P, 'cy', Cy)).toBe('unique') }
  expect([await shown(one.holders.bea.e.h), await shown(one.holders.cy.e.h)]).toEqual([{ Bea: 'mutual' }, { Cy: 'mutual' }])
  return { seed, one, P, Bea, Cy }
}
const refusedIn = (dv, name) => cameTo(dv, dv.holders[name].results, name).filter((x) => /failed|refused/.test(x))

describe('a holder for each relation, over the same logs', () => {
  for (const [how, title] of [[scans, 'the person scans'], [shows, 'the person shows a card, which stands in the log of the relation that comes of it, and accepts']]) {
    test(`${title}; the relations interleave in time: a second device builds the holders in either order, each from the founding and its own log: every holder the same, nothing refused, and both friends take what it writes`, async () => {
      const s = await partedStory(how)
      for (const seq of [['bea', 'cy'], ['cy', 'bea']]) {
        const two = split('dev-2', s.seed, () => tick())
        await replayIn(two, s.one, seq)
        for (const n of seq) {
          expect([seq, n, differences(await stateIn(s.one, n), await stateIn(two, n))]).toEqual([seq, n, []])
          expect(refusedIn(two, n)).toEqual([])
        }
        expect([await shown(two.holders.bea.e.h), await shown(two.holders.cy.e.h)]).toEqual([{ Bea: 'mutual' }, { Cy: 'mutual' }])
        expect(await talks(parted(two), 'bea', s.Bea)).toBe('unique')
        expect(await talks(parted(two), 'cy', s.Cy)).toBe('unique')
      }
    }, 120_000)
  }

  test('run wrong on purpose, a second device whose holders begin without the founding: no holder is the same', async () => {
    const s = await partedStory(scans)
    const two = split('dev-2', s.seed, () => tick(), 'a holder begins without the founding')
    await replayIn(two, s.one, ['bea', 'cy'])
    for (const n of ['bea', 'cy']) expect(differences(await stateIn(s.one, n), await stateIn(two, n)).length).toBeGreaterThan(0)
  }, 120_000)

  test('what needs two relations at once does not run: joining the two contacts is refused, the holder of one relation does not know the other contact', async () => {
    const s = await partedStory(scans)
    const [bea, cy] = [await contactOf(s.P, 'bea', s.Bea), await contactOf(s.P, 'cy', s.Cy)]
    const joined = await s.P.act('bea', { act: 'merge', contacts: [bea.id, cy.id] })
    expect(joined.result).toMatchObject({ ok: false, code: 'unknown-contact' })
  }, 120_000)

  test('not tried: an act in the personal log after a holder of a relation began', async () => {
    const s = await partedStory(scans)
    await expect(s.P.act(PERSONAL, { act: 'show', name: 'Al' })).rejects.toThrow('not tried')
  }, 120_000)
})
