// Pages and base-with-supplement on the same sequences (src/lab/star-delta/COMPARE.md).
import { describe, expect, test } from 'vitest'
import * as pages from '../src/lab/star-pages/run'
import { checkVersion as checkPage } from '../src/lab/star-pages/form'
import * as delta from '../src/lab/star-delta/run'
import { checkVersion as checkDelta, type SupplementBody } from '../src/lab/star-delta/form'

const { anchor, pairFor } = pages
const FORMS = [['pages', pages], ['delta', delta]] as const
/** two anchors on one page and one on another, for the pages; any three do for the other form */
async function three (): Promise<[string, string, string]> {
  const R = await pages.start(), [x, y] = pages.anchorsOn(R, '000', 2), [z] = pages.anchorsOn(R, '111', 1)
  return [x!, y!, z!]
}

describe('a document is lost and nothing sends it again', () => {
  test('the removal is lost, then changes elsewhere: pages keep showing the removed contact, the supplement of the next change drops it', async () => {
    const [x, , z] = await three(), shown: Record<string, boolean[]> = {}
    for (const [name, F] of FORMS) {
      const R = await F.start()
      R.device.admit(x)
      for (const o of await F.issue(R as never)) await F.deliver(R as never, o as never)
      R.device.remove(x); await F.issue(R as never); R.bag = []
      shown[name] = []
      for (let i = 0; i < 20; i++) {
        if (i % 2) R.device.remove(z); else R.device.admit(z)
        for (const o of await F.issue(R as never)) await F.deliver(R as never, o as never)
        F.tell(R as never)
        shown[name]!.push((await R.receiver.shows([x])).length === 1)
      }
    }
    expect(shown.pages).toEqual(Array(20).fill(true))
    expect(shown.delta).toEqual(Array(20).fill(false))
  }, 300_000)

  test('the receiver holds a version, the next is lost with what the receiver says, a third arrives: pages rest at a list with the removed contact, the other form at the list', async () => {
    // (a supplement names the versions just below what it replaces, in places that are filled anyway; the pages
    // bench names only what the device stands at. Up to three lost in a row: tests/star-delta.test.ts)
    const [x, y, z] = await three(), rest: Record<string, [boolean, boolean]> = {}
    for (const [name, F] of FORMS) {
      const R = await F.start()
      R.device.admit(x)
      for (const o of await F.issue(R as never)) await F.deliver(R as never, o as never)
      R.device.admit(y)
      for (const o of await F.issue(R as never)) await F.deliver(R as never, o as never)
      R.device.remove(x); await F.issue(R as never); R.bag = []
      R.device.remove(y); R.device.admit(anchor(901))
      void z
      const end = await F.issue(R as never)
      R.bag = []
      for (const o of end) await F.deliver(R as never, o as never)
      R.reports = []
      rest[name] = [(await R.receiver.shows([x])).length === 0, await F.agree(R as never, [x, y, anchor(901)])]
    }
    expect(rest.delta).toEqual([true, true])
    expect(rest.pages![1]).toBe(false)
  }, 300_000)

  test('the last document is lost and nothing changes after it: both stay behind', async () => {
    const [x] = await three()
    for (const [, F] of FORMS) {
      const R = await F.start()
      R.device.admit(x)
      for (const o of await F.issue(R as never)) await F.deliver(R as never, o as never)
      R.device.remove(x); await F.issue(R as never); R.bag = []
      expect([(await F.settle(R as never)).quiet, await F.agree(R as never, [x])]).toEqual([true, false])
    }
  }, 300_000)
})

describe('two devices', () => {
  test('one removes a contact, the other removes it and meets it anew: both forms show it after they met; with one more removal on the first, neither does', async () => {
    // the list of two devices is joined by a count per anchor in both benches: a stand-in, not the rule of the log
    const [x] = await three(), after: Record<string, boolean[]> = {}
    for (const [name, F] of FORMS) {
      after[name] = []
      for (const more of [false, true]) {
        const R = await F.start(1, {}, 2)
        for (const d of R.devices) d.admit(x)
        await F.settle(R as never)
        R.devices[0]!.remove(x)
        if (more) { R.devices[0]!.admit(x); R.devices[0]!.remove(x) }
        R.devices[1]!.remove(x); R.devices[1]!.admit(x)
        expect((await F.settle(R as never)).quiet).toBe(true)
        after[name]!.push((await R.receiver.shows([x])).length === 1)
      }
    }
    expect(after).toEqual({ pages: [true, false], delta: [true, false] })
  }, 300_000)
})

describe('what the contact reads without knowing anyone', () => {
  test('pages: two versions of a page share no value, whether a contact was added or removed', async () => {
    const [x, y] = await three(), R = await pages.start(), { pair, xPriv } = await pairFor(1, 1), shared: number[] = []
    R.device.admit(x)
    let before = new Set<string>()
    for (const change of [() => {}, () => R.device.admit(y), () => R.device.remove(x)]) {
      change()
      const out = (await pages.issue(R)).filter((o) => o.page === '000')
      const c = await checkPage(pair, xPriv, out[0]!.envelope)
      if (!c.ok) throw new Error(c.reason)
      shared.push(c.body.blinded.filter((v) => before.has(v)).length)
      before = new Set(c.body.blinded)
    }
    expect(shared).toEqual([0, 0, 0])
  })

  test('base and supplement: an addition changes no strike, a removal from the base changes exactly one: the contact tells them apart', async () => {
    const [x, y, z] = await three(), R = await delta.start(), { pair, xPriv } = await pairFor(1, 1), changed: number[] = []
    R.device.admit(x); R.device.admit(y)
    await delta.issue(R)
    let before: string[] | null = null
    for (const change of [() => R.device.admit(z), () => R.device.admit(anchor(900)), () => R.device.remove(x), () => R.device.remove(z), () => R.device.remove(y)]) {
      change()
      const [o] = await delta.issue(R), c = await checkDelta(pair, xPriv, o!.envelope)
      if (!c.ok) throw new Error(c.reason)
      const struck = (c.body as SupplementBody).struck
      if (before !== null) changed.push(struck.filter((v) => !before!.includes(v)).length)
      before = struck
    }
    // (the third removal takes back an addition of this supplement: no strike, an added value less)
    expect(changed).toEqual([0, 1, 0, 1])
  })
})

describe.runIf(process.env.MEASURE === '1')('lengths', () => {
  test('one document of each kind at 100 and 300 contacts', async () => {
    const line: string[] = []
    for (const n of [100, 300]) {
      const P = Array.from({ length: n + 1 }, (_, i) => anchor(i))
      const D = await delta.start(), G = await pages.start()
      for (const a of P.slice(0, n)) { D.device.admit(a); G.device.admit(a) }
      const base = await delta.issue(D), first = await pages.issue(G)
      D.device.admit(P[n]!); G.device.admit(P[n]!)
      const supplement = await delta.issue(D), page = await pages.issue(G)
      expect([base.map((o) => o.kind), supplement.map((o) => o.kind)]).toEqual([['base'], ['supplement']])
      line.push(`${n} contacts: base ${delta.sizeOf(base[0]!)} B, supplement ${delta.sizeOf(supplement[0]!)} B; pages at first ${first.length} of ${pages.sizeOf(first[0]!)} B, a change ${page.length} of ${pages.sizeOf(page[0]!)} B`)
    }
    console.log(line.join('\n'))
  }, 600_000)
})
