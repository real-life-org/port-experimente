// own-devices, the contact stock, further runs toward its bounds
// (own-devices/CONTEXT.md, "Further runs"): states of the phone the first
// runs did not reach, and what the laptop keeps about the stock in place when
// its process is lost. Over the published library 0.51.0. Asserted as seen.
import { describe, expect, test } from 'vitest'
import { Laptop, STOCK, at, copyOf, ev, exchange, met, mk, ok, settle, short, stockOf, tick, warm, went, type Disk, type Exchange } from '../src/lab/own-devices/context'

/* eslint-disable @typescript-eslint/no-explicit-any */
let fills = 600
async function pair (): Promise<{ P: any, F: any, cF: string, cP: string }> {
  const P = await mk(++fills), F = await mk(++fills)
  const { a: cF, b: cP } = await met(P, F)
  await warm(P, cF, F, cP)
  return { P, F, cF, cP }
}
const isAck = (o: any): boolean => short(o.type).startsWith('delivery-ack/')
const outcome = (x: Exchange): string => (x.sent === false ? `refused: ${x.refusal}` : went(x) ? 'went' : `receiver ${x.receiver} (${x.reason})`)

describe('the contact stock: states of the phone', () => {
  test('a stock read right after the phone scanned a card: the contact is there and not ready, on the phone and on the laptop; the laptop takes the new contact\'s first message with that stock and can write from then on', async () => {
    const P = await mk(++fills), G = await mk(++fills)
    const shown = ok(await G.h.show(at({ name: 'G' })))
    const sc = ok(await P.h.scan(ev(shown, 'encounter.shown')[0].card, at({ name: 'P' })))
    const cG = ev(sc, 'contact.added')[0].contactId
    expect((await P.read()).messages.ready).toEqual([])
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    expect([(await P.h.sendMessage(cG, 'x', at())).code, (await L.h.sendMessage(cG, 'x', at())).code]).toEqual(['not-ready', 'not-ready'])
    // the ceremony ends between the phone and G; the laptop keeps the stock from before
    const got = await G.h.receive(sc.outbound.find((o: any) => short(o.type).startsWith('encounter-bundle/')).envelope, tick())
    const cPg = ev(got, 'contact.added')[0].contactId
    const d = ok(await G.h.decide((await G.h.prompts()).find((p: any) => p.kind === 'encounter-confirm').id, 'accept', at()))
    await settle([P, G], [...got.outbound, ...d.outbound])
    for (let i = 0; i < 6; i++) await settle([P, G])
    expect(outcome(await exchange(G, cPg, L, 'G\'s first message, taken by the laptop'))).toBe('went')
    expect((await L.read()).messages.ready).toHaveLength(1)
    expect(outcome(await exchange(L, cG, G, 'and back'))).toBe('went')
  }, 60_000)

  test('a block and a second meeting: the block stays on the one relationship, and with that stock the laptop refuses to write under either id and shows nothing of the friend', async () => {
    const { P, F, cF } = await pair()
    ok(await P.h.block(cF, at()))
    const blocked = (await P.read()).messages.blocked
    const again = await met(P, F)
    expect((await P.read()).messages.blocked).toEqual(blocked)
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    expect([(await L.h.sendMessage(cF, 'x', at())).code, (await L.h.sendMessage(again.a, 'x', at())).code]).toEqual(['blocked', 'blocked'])
    const quiet = await L.h.receive(ok(await F.h.sendMessage(again.b, 'from the blocked friend', at())).outbound[0].envelope, tick())
    expect([quiet.disposition, ev(quiet, 'message.received').length, quiet.outbound.filter(isAck).length]).toEqual(['unique', 0, 1])
  }, 60_000)

  test('the phone lets a contact go: with the next stock the laptop refuses to write to it and a message of it ends failed; a send the laptop had open for it stays submitted and is handed out again when due', async () => {
    const { P, F, cF, cP } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const open = ok(await L.h.sendMessage(cF, 'open at the laptop', at()))
    const digest = ev(open, 'message.sent')[0].digest
    ok(await P.h.depart(cF, at()))
    const st = await P.read()
    expect([Object.keys(st.contacts), Object.keys(st.relationships)]).toEqual([[], []])
    expect(await L.take(await stockOf(P))).toBe('applied')
    expect((await L.h.sendMessage(cF, 'x', at())).code).toBe('unknown-contact')
    const late = await L.h.receive(ok(await F.h.sendMessage(cP, 'to one who left', at())).outbound[0].envelope, tick())
    expect([late.disposition, late.reason, ev(late, 'message.received').length]).toEqual(['failed', 'validation-failed', 0])
    const before = (await L.h.deliveryStatus(digest)).items[0]
    expect(before.status).toBe('submitted')
    const due = (await L.h.resume(before.nextAttemptAt + 1)).outbound
    expect(due.map((o: any) => [short(o.type), o.envelope.rkid])).toEqual([['message/0.1', open.outbound[0].envelope.rkid]])
    expect((await L.h.deliveryStatus(digest)).items[0].status).toBe('submitted')
  }, 60_000)

  test('two contacts merged into one, with two relationships: under either id the laptop writes to the key the phone writes to', async () => {
    const P = await mk(++fills), F = await mk(++fills), G = await mk(++fills)
    const f = await met(P, F); await warm(P, f.a, F, f.b)
    const g = await met(P, G); await warm(P, g.a, G, g.b)
    ok(await P.h.merge([f.a, g.a], at()))
    const contacts = Object.values((await P.read()).contacts) as any[]
    expect(contacts.map((c) => [c.relIds.length, c.aliases.length])).toEqual([[2, 1]])
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const keys: string[][] = []
    for (const id of [f.a, g.a]) keys.push([ok(await P.h.sendMessage(id, 'x', at())).outbound[0].envelope.rkid, ok(await L.h.sendMessage(id, 'x', at())).outbound[0].envelope.rkid])
    expect(keys[0]![1]).toBe(keys[0]![0])
    expect(keys[1]![1]).toBe(keys[1]![0])
    expect(keys[1]![0]).toBe(keys[0]![0])                                    // the one contact has one channel that is chosen
  }, 60_000)

  test('a second meeting, the stock read after every document the phone or the friend takes: at each of these moments the laptop with that stock writes to the friend as the friend then stands, and takes or refuses the friend\'s message exactly as the phone does', async () => {
    const { P, F, cF } = await pair()
    const shown = ok(await F.h.show(at({ name: 'F' })))
    const sc = ok(await P.h.scan(ev(shown, 'encounter.shown')[0].card, at({ name: 'P' })))
    const snaps: any[] = [{ at: 'after the scan', stock: await stockOf(P), P: await copyOf(P), F: await copyOf(F) }]
    const got = await F.h.receive(sc.outbound.find((o: any) => short(o.type).startsWith('encounter-bundle/')).envelope, tick())
    const d = ok(await F.h.decide((await F.h.prompts()).find((p: any) => p.kind === 'encounter-confirm').id, 'accept', at()))
    const outb = [...got.outbound, ...d.outbound]
    let idle = 0, n = 0, last = JSON.stringify(snaps[0].stock.parts)
    while (idle < 8) {
      if (!outb.length) { const when = tick(); for (const p of [P, F]) outb.push(...(await p.h.resume(when)).outbound); if (!outb.length) { idle++; continue } }
      idle = 0
      const o = outb.shift()
      for (const to of [P, F]) {
        if (!Object.hasOwn((await to.read()).addresses.keys, o.envelope.rkid)) continue
        const r = await to.h.receive(o.envelope, tick())
        if (r.disposition === 'unique' || r.disposition === 'duplicate-known') outb.push(...r.outbound)
        // a moment is kept where an acknowledgement was not all that moved
        const stock = await stockOf(P)
        const now = JSON.stringify(stock.parts)
        if (!isAck(o) || now !== last) snaps.push({ at: `${++n}: ${to === P ? 'the phone' : 'the friend'} took ${short(o.type)}`, stock, P: await copyOf(P), F: await copyOf(F) })
        last = now
        break
      }
    }
    expect(snaps.length).toBeGreaterThan(8)
    const seen = new Set<string>()
    for (const s of snaps) {
      const L = await Laptop.start(P.fill)
      await L.take(s.stock)
      expect(outcome(await exchange(L, cF, s.F, 'to the friend as it stands')), s.at).toBe('went')
      const fContact = Object.keys((await s.F.read()).contacts)[0] as string
      const env = ok(await s.F.h.sendMessage(fContact, 'from the friend as it stands', at())).outbound[0].envelope
      const [atLaptop, atPhone] = [await L.h.receive(env, tick()), await s.P.h.receive(env, tick())]
      expect([atLaptop.disposition, atLaptop.reason, ev(atLaptop, 'message.received').length], s.at).toEqual([atPhone.disposition, atPhone.reason, ev(atPhone, 'message.received').length])
      seen.add(`${atPhone.disposition}${atPhone.reason ? ' ' + atPhone.reason : ''}`)
    }
    // The phone takes the friend's message at most of these moments. Where the phone has retired the first
    // channel before the friend did, it refuses a message the friend still writes on it, and so does the laptop;
    // whether such a moment occurs depends on the order in which the two settle.
    for (const answer of seen) expect(['unique', 'failed validation-failed']).toContain(answer)
    expect(seen.has('unique')).toBe(true)
  }, 240_000)

  test('the old key let go, in both orders: the acknowledgement before the stock ends delivered; the stock before the acknowledgement ends submitted, and the acknowledgement cannot be opened', async () => {
    const run = async (order: string): Promise<any> => {
      const { P, F, cF } = await pair()
      const L = await Laptop.start(P.fill)
      await L.take(await stockOf(P))
      const sent = ok(await L.h.sendMessage(cF, 'delivered over the old channel', at()))
      const ack = (await F.h.receive(sent.outbound[0].envelope, tick())).outbound.find(isAck)
      await met(P, F)
      await P.h.tick(tick(100 * 86_400_000)); await P.h.resume(tick())
      const s = await stockOf(P)
      const steps: string[] = []
      const takeAck = async (): Promise<void> => { const g = await L.h.receive(ack.envelope, tick()); steps.push(`ack ${g.disposition}${g.reason ? ' ' + g.reason : ''}`) }
      const takeStock = async (): Promise<void> => { steps.push('stock ' + await L.take(s)) }
      if (order === 'ack first') { await takeAck(); await takeStock() } else { await takeStock(); await takeAck() }
      return { steps, status: (await L.h.deliveryStatus(ev(sent, 'message.sent')[0].digest)).items[0].status, tombstones: (await L.read()).addresses.tombstones.length }
    }
    expect(await run('ack first')).toEqual({ steps: ['ack unique', 'stock applied'], status: 'delivered', tombstones: 1 })
    expect(await run('stock first')).toEqual({ steps: ['stock applied', 'ack failed decryption-failed'], status: 'submitted', tombstones: 1 })
  }, 60_000)

  test('after the key was let go an older stock does not bring it back: it does nothing, and the laptop\'s addresses stay as the later stock has them', async () => {
    const { P, F, cF } = await pair()
    const L = await Laptop.start(P.fill)
    await met(P, F)
    const withKey = await stockOf(P)
    await L.take(withKey)
    await P.h.tick(tick(100 * 86_400_000)); await P.h.resume(tick())
    const letGo = await stockOf(P)
    expect(await L.take(letGo)).toBe('applied')
    const keys = Object.keys((await L.read()).addresses.keys).sort()
    expect(Object.keys(withKey.parts.addresses.keys).length - keys.length).toBe(1)
    expect(await L.take(withKey)).toBe('older')
    expect(Object.keys((await L.read()).addresses.keys).sort()).toEqual(keys)
    expect(outcome(await exchange(L, cF, F, 'still over the open channel'))).toBe('went')
  }, 60_000)
})

describe('the contact stock: what the laptop keeps about the stock in place', () => {
  test('a stock that is not whole is not taken, whatever its revision, and the stock in place stays', async () => {
    const { P, F, cF } = await pair()
    const L = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L.take(s0)
    await met(P, F)
    const s1 = await stockOf(P)
    for (const part of STOCK) {
      const parts = { ...s1.parts }; delete parts[part]
      expect(await L.take({ ...s1, parts }), part).toBe('incomplete')
    }
    expect(L.rev).toBe(s0.rev)
    expect(await L.take(s1)).toBe('applied')
    expect(outcome(await exchange(L, cF, F, 'with the whole stock'))).toBe('went')
  }, 60_000)

  test('the process is lost and the laptop starts from its disk: the revision in place, the comparison with the stock last taken and what the laptop earned itself are all there again', async () => {
    const { P, F, cF, cP } = await pair()
    const s = await stockOf(P)
    const unready = { ...s, parts: { ...s.parts, 'messages.ready': [] } }
    const disk: Disk = (await (async () => { const L0 = await Laptop.start(P.fill); await L0.take(unready); expect(outcome(await exchange(F, cP, L0, 'earned'))).toBe('went'); return L0.disk })())
    const L = await Laptop.over(P.fill, disk)                               // nothing but the disk
    expect(L.rev).toBe(s.rev)
    expect(await L.take(unready)).toBe('same')
    expect(await L.take({ ...unready, parts: { ...unready.parts, contacts: {} } })).toBe('conflict')
    ok(await P.h.setProfile({ name: 'P' }, at()))
    const later = await stockOf(P)
    expect(await L.take({ ...later, parts: { ...later.parts, 'messages.ready': [] } })).toBe('applied')
    expect((await L.read()).messages.ready).toHaveLength(1)                   // earned before the loss, kept after it
    expect(outcome(await exchange(L, cF, F, 'still ready'))).toBe('went')
  }, 60_000)

  test('the process is lost between the write of the store and the note beside it: the laptop comes back with the new stock in its store and the old revision in its note, takes the same stock again, and ends where it would have', async () => {
    const { P, F, cF } = await pair()
    const L0 = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L0.take(s0)
    const again = await met(P, F)
    const s1 = await stockOf(P)
    expect(await L0.take(s1, { lostAfterStore: true })).toBe('applied')
    const L = await Laptop.over(P.fill, L0.disk)
    expect(L.rev).toBe(s0.rev)                                              // the note is behind the store
    expect(Object.keys((await L.read()).contacts)).toEqual(Object.keys(s1.parts.contacts))
    expect(outcome(await exchange(L, again.a, await copyOf(F), 'with the store ahead of the note'))).toBe('went')
    expect(await L.take(s0)).toBe('same')                                   // the old stock would be compared as the one in place: nothing is put back
    expect(await L.take(s1)).toBe('applied')
    expect(L.rev).toBe(s1.rev)
    expect(outcome(await exchange(L, again.a, F, 'after taking it again'))).toBe('went')
  }, 60_000)
})
