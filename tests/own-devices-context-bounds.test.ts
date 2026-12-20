// own-devices, the contact stock, further runs toward its bounds
// (own-devices/CONTEXT.md, "Further runs"): states of the phone the first
// runs did not reach, and what the laptop keeps about the stock in place when
// its process is lost. Over the published library 0.51.0. Asserted as seen.
import { describe, expect, test } from 'vitest'
import { InMemoryStore } from 'rltp-context/testing'
import { Laptop, STOCK, at, clone, copyOf, ev, exchange, met, mk, ok, settle, short, sorted, stockOf, tick, warm, went, type Disk, type Exchange, type Stock } from '../src/lab/own-devices/context'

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
/** a laptop of its own over a copy of another's disk: the two do not touch each other */
async function branch (L: Laptop): Promise<Laptop> {
  const store = new InMemoryStore()
  await store.commit(null, clone(await L.read()))
  return Laptop.over(L.fill, { store, note: clone(L.disk.note) })
}
/** what is on a laptop's disk, as one text */
const disk = async (L: Laptop): Promise<string> => JSON.stringify([await L.read(), L.disk.note])
/** the relationships of a contact as the holder's view gives them */
const relsOf = async (h: any, id: string): Promise<any[]> => (await h.contact(id))?.relationships ?? []
/** what a holder said of a message given to it: disposition, reason, shown, acknowledged, in the inbox */
async function taken (who: { h: any }, envelope: any, when: number): Promise<any[]> {
  const before = (await who.h.inbox()).length
  const r = await who.h.receive(envelope, when)
  return [r.disposition, r.reason, ev(r, 'message.received').length, (r.outbound ?? []).filter(isAck).length, (await who.h.inbox()).length - before]
}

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

  test('a block and a second meeting with the same person: two ids, one relationship, the block on it as before; with that stock the laptop refuses to write under either id, and a message of the friend is taken and acknowledged, raises nothing and adds nothing to the inbox', async () => {
    const { P, F, cF } = await pair()
    ok(await P.h.block(cF, at()))
    const blocked = (await P.read()).messages.blocked
    const again = await met(P, F)
    const st = await P.read()
    expect(again.a).not.toBe(cF)
    expect(Object.values(st.relationships).filter((r: any) => r.chainedInto === null)).toHaveLength(1)
    expect(st.messages.blocked).toEqual(blocked)
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    expect([(await L.h.sendMessage(cF, 'x', at())).code, (await L.h.sendMessage(again.a, 'x', at())).code]).toEqual(['blocked', 'blocked'])
    const env = ok(await F.h.sendMessage(again.b, 'from the blocked friend', at())).outbound[0].envelope
    expect(await taken(L, env, tick())).toEqual(['unique', undefined, 0, 1, 0])
  }, 60_000)

  test('a blocked contact merged with another: two relationships, both blocked; under either id the phone and the laptop refuse to write, and messages of both persons raise nothing on either', async () => {
    const P = await mk(++fills), F = await mk(++fills), G = await mk(++fills)
    const f = await met(P, F); await warm(P, f.a, F, f.b)
    const g = await met(P, G); await warm(P, g.a, G, g.b)
    ok(await P.h.block(f.a, at()))
    ok(await P.h.merge([f.a, g.a], at()))
    const st = await P.read()
    expect([Object.keys(st.contacts).length, Object.keys(st.relationships).length, st.messages.blocked.length]).toEqual([1, 2, 2])
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    for (const id of [f.a, g.a]) expect([(await P.h.sendMessage(id, 'x', at())).code, (await L.h.sendMessage(id, 'x', at())).code], id).toEqual(['blocked', 'blocked'])
    for (const [who, c] of [[F, f.b], [G, g.b]] as const) {
      const env = ok(await who.h.sendMessage(c, 'to the merged contact', at())).outbound[0].envelope
      const when = tick()
      expect(await taken(L, env, when)).toEqual(['unique', undefined, 0, 1, 0])
      expect(await taken(await copyOf(P), env, when)).toEqual(['unique', undefined, 0, 1, 0])
    }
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

  test('two contacts merged into one, with two relationships: under either id the laptop writes to the key the phone writes to; the phone then lets the chosen relationship go, the key changes without any meeting, and the laptop follows with the next stock and not before', async () => {
    const P = await mk(++fills), F = await mk(++fills), G = await mk(++fills)
    const f = await met(P, F); await warm(P, f.a, F, f.b)
    const g = await met(P, G); await warm(P, g.a, G, g.b)
    ok(await P.h.merge([f.a, g.a], at()))
    const contacts = Object.values((await P.read()).contacts) as any[]
    expect(contacts.map((c) => [c.relIds.length, c.aliases.length])).toEqual([[2, 1]])
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const keyOf = async (who: { h: any }, id: string): Promise<string> => ok(await who.h.sendMessage(id, 'x', at())).outbound[0].envelope.rkid
    const first = await keyOf(P, f.a)
    expect([await keyOf(P, g.a), await keyOf(L, f.a), await keyOf(L, g.a)]).toEqual([first, first, first])
    // the relationship whose open channel the key belongs to
    const chosen = Object.values((await P.read()).relationships).find((r: any) => r.tuples.some((t: any) => !t.deactivated && t.counterpartKeyAgreement === first)) as any
    const id = contacts[0].id                                               // the id the merged contact stands under
    ok(await P.h.depart(id, at({ relationshipId: chosen.id })))
    const left = Object.keys((await P.read()).contacts)
    expect(left).toHaveLength(1)                                            // one contact is left, under whichever id the library keeps
    const second = await keyOf(P, left[0] as string)
    expect(second).not.toBe(first)
    expect(await keyOf(L, id)).toBe(first)                                  // the stock from before: still the key of the relationship that is gone
    expect(await L.take(await stockOf(P))).toBe('applied')
    expect(await keyOf(L, left[0] as string)).toBe(second)
  }, 60_000)

  for (const order of ['as they come', 'the phone first'] as const) {
    test(`a second meeting, the stock read after every document either side takes (${order}): with the stock of each moment a laptop writes to the friend as the friend then stands, and a second laptop is given the friend's next message at the same time as the phone of that moment and answers as the phone does`, async () => {
      const { P, F, cF } = await pair()
      const firstKey = Object.keys((await P.read()).addresses.keys)
      const moments: any[] = []
      const mark = async (what: string): Promise<void> => { moments.push({ what, stock: await stockOf(P), P: await copyOf(P), F: await copyOf(F) }) }
      const shown = ok(await F.h.show(at({ name: 'F' })))
      const sc = ok(await P.h.scan(ev(shown, 'encounter.shown')[0].card, at({ name: 'P' })))
      await mark('the phone scanned')
      const got = await F.h.receive(sc.outbound.find((o: any) => short(o.type).startsWith('encounter-bundle/')).envelope, tick())
      await mark('the friend took the bundle')
      const d = ok(await F.h.decide((await F.h.prompts()).find((p: any) => p.kind === 'encounter-confirm').id, 'accept', at()))
      await mark('the friend accepted')
      const outb = [...got.outbound, ...d.outbound]
      let idle = 0
      while (idle < 8) {
        if (!outb.length) { const when = tick(); for (const p of [P, F]) outb.push(...(await p.h.resume(when)).outbound); if (!outb.length) { idle++; continue } }
        idle = 0
        const mine = async (o: any, who: any): Promise<boolean> => Object.hasOwn((await who.read()).addresses.keys, o.envelope.rkid)
        let at0 = 0
        if (order === 'the phone first') for (let i = 0; i < outb.length; i++) if (await mine(outb[i], P)) { at0 = i; break }
        const [o] = outb.splice(at0, 1)
        for (const to of [P, F]) {
          if (!await mine(o, to)) continue
          const r = await to.h.receive(o.envelope, tick())
          if (r.disposition === 'unique' || r.disposition === 'duplicate-known') outb.push(...r.outbound)
          await mark(`${to === P ? 'the phone' : 'the friend'} took ${short(o.type)}`)   // every document, acknowledgements too
          break
        }
      }
      expect(moments.length).toBeGreaterThan(12)
      const answers = new Set<string>()
      for (const [i, m] of moments.entries()) {
        const where = `moment ${i}: ${m.what}`
        // the way out, on a laptop and a friend of its own
        const out = await Laptop.start(P.fill)
        await out.take(m.stock)
        expect(outcome(await exchange(out, cF, await copyOf(m.F), 'to the friend as it stands')), where).toBe('went')
        // the way back, on another laptop and the phone of that moment: the friend writes first, both are given the
        // same envelope at the same time, and neither has seen anything since the moment
        // (while the two settle the friend holds the phone under two contacts: it writes to each of them)
        for (const id of Object.keys((await m.F.read()).contacts)) {
          const back = await Laptop.start(P.fill)
          await back.take(m.stock)
          const env = ok(await (await copyOf(m.F)).h.sendMessage(id, 'from the friend as it stands', at())).outbound[0].envelope
          const when = tick()
          const [atLaptop, atPhone] = [await taken(back, env, when), await taken(await copyOf(m.P), env, when)]
          expect(atLaptop, where).toEqual(atPhone)
          answers.add(`${atPhone[0]}${atPhone[1] ? ' ' + atPhone[1] : ''}`)
          const retired = Object.values(m.stock.parts.relationships).flatMap((r: any) => r.tuples.filter((t: any) => t.deactivated).map((t: any) => t.rkid))
          // a refusal is the retired channel's, and only its: the envelope goes to the phone's first key exactly where the phone holds that channel as retired
          expect([atPhone[0] === 'failed', firstKey.includes(env.rkid) && retired.includes(env.rkid)], where).toEqual(atPhone[0] === 'failed' ? [true, true] : [false, false])
        }
      }
      for (const a of answers) expect(['unique', 'failed validation-failed']).toContain(a)
      if (order === 'the phone first') expect([...answers].sort()).toEqual(['failed validation-failed', 'unique'])
    }, 300_000)
  }

  test('the old key let go, both orders from one send: the late acknowledgement goes to a key the phone held and then let go; acknowledgement before the stock ends delivered, stock before the acknowledgement ends submitted with the acknowledgement unopened; the open send is still the laptop\'s after a restart, with its digest and the key it was made for, and an older stock does nothing', async () => {
    const { P, F, cF } = await pair()
    const L0 = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L0.take(s0)
    const sent = ok(await L0.h.sendMessage(cF, 'delivered over the old channel', at()))
    const digest = ev(sent, 'message.sent')[0].digest
    const ack = (await F.h.receive(sent.outbound[0].envelope, tick())).outbound.find(isAck)
    await met(P, F)
    expect(Object.keys((await P.read()).addresses.keys)).toContain(ack.envelope.rkid)        // held after the second meeting
    await P.h.tick(tick(100 * 86_400_000)); await P.h.resume(tick())
    const st = await P.read()
    expect(Object.keys(st.addresses.keys)).not.toContain(ack.envelope.rkid)                  // let go a hundred days later
    const s = await stockOf(P)
    const ends: Record<string, any> = {}
    for (const order of ['ack first', 'stock first']) {
      const L = await branch(L0)
      const steps: string[] = []
      const takeAck = async (): Promise<void> => { const g = await L.h.receive(ack.envelope, tick()); steps.push(`ack ${g.disposition}${g.reason ? ' ' + g.reason : ''}`) }
      const takeStock = async (): Promise<void> => { steps.push('stock ' + await L.take(s)) }
      if (order === 'ack first') { await takeAck(); await takeStock() } else { await takeStock(); await takeAck() }
      const again = await Laptop.over(P.fill, L.disk)                                          // a restart from the disk
      const item = (await again.h.deliveryStatus(digest)).items[0]
      const held = (await again.read()).outbox[digest]
      ends[order] = { steps, status: item.status, heldKey: held?.envelope?.rkid ?? null, older: await again.take(s0), statusAfter: (await again.h.deliveryStatus(digest)).items[0].status }
    }
    expect(ends['ack first']).toEqual({ steps: ['ack unique', 'stock applied'], status: 'delivered', heldKey: sent.outbound[0].envelope.rkid, older: 'older', statusAfter: 'delivered' })
    expect(ends['stock first']).toEqual({ steps: ['stock applied', 'ack failed decryption-failed'], status: 'submitted', heldKey: sent.outbound[0].envelope.rkid, older: 'older', statusAfter: 'submitted' })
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
    const gone = Object.keys(withKey.parts.addresses.keys).filter((k) => !keys.includes(k))
    expect(gone).toHaveLength(1)
    expect(await L.take(withKey)).toBe('older')
    expect(Object.keys((await L.read()).addresses.keys).sort()).toEqual(keys)
    expect(outcome(await exchange(L, cF, F, 'still over the open channel'))).toBe('went')
  }, 60_000)

  test('the carrier: the phone\'s view of a relationship names its carrier nonce and the friend\'s delivery hints; a laptop with the stock has neither; with the phone\'s register and encounter records as well it has both', async () => {
    const P = await mk(++fills), F = await mk(++fills)
    const offer = (hint: string): any => ({ nonce: crypto.getRandomValues(new Uint8Array(32)), deliveryHints: [hint] })
    const { a: cF } = await met(P, F, { a: offer('hint-of-the-phone'), b: offer('hint-of-the-friend') })
    const atPhone = await relsOf(P.h, cF)
    expect(atPhone).toHaveLength(1)
    expect(atPhone[0].carrierNonce?.generation).toBe('1')
    expect(atPhone[0].counterpartDeliveryHints).toEqual(['hint-of-the-friend'])
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    const atLaptop = await relsOf(L.h, cF)
    expect([atLaptop.length, atLaptop[0].carrierNonce, atLaptop[0].counterpartDeliveryHints]).toEqual([1, undefined, undefined])
    const more = await Laptop.start(P.fill)
    await more.take(await stockOf(P, [...STOCK, 'register', 'encounter']))
    const withMore = await relsOf(more.h, cF)
    expect([withMore[0].carrierNonce, withMore[0].counterpartDeliveryHints]).toEqual([atPhone[0].carrierNonce, atPhone[0].counterpartDeliveryHints])
  }, 60_000)

  test('a send the laptop has prepared when a stock with a block is put in place: its write meets the store as the stock left it, the holder decides anew, and the send ends blocked with nothing in the outbox', async () => {
    const { P, cF } = await pair()
    const L = await Laptop.start(P.fill)
    await L.take(await stockOf(P))
    ok(await P.h.block(cF, at()))
    const withBlock = await stockOf(P)
    const sending = L.h                                                     // the holder that prepares the send; `take` opens another
    const real = L.store.commit.bind(L.store)
    const seen: any[] = []
    L.store.commit = (async (version: any, next: any) => {
      L.store.commit = real                                                 // once: the stock comes in between the preparation and its write
      seen.push(await L.take(withBlock))
      const c = await real(version, next)
      seen.push((c as any).ok === false ? (c as any).reason ?? 'refused' : 'written')
      return c
    }) as any
    const r = await sending.sendMessage(cF, 'prepared before the block', at())
    expect(seen).toEqual(['applied', 'conflict'])
    expect([r.ok, r.code]).toEqual([false, 'blocked'])
    expect(Object.keys((await L.read()).outbox)).toEqual([])
  }, 60_000)
})

describe('the contact stock: what the laptop keeps about the stock in place', () => {
  test('a stock that lacks a part is not taken, at a later, the same and an earlier revision, and neither the store nor the note changes', async () => {
    const { P, F, cF } = await pair()
    const L = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    ok(await P.h.setProfile({ name: 'P' }, at()))
    const s1 = await stockOf(P)
    await L.take(s1)
    await met(P, F)
    const s2 = await stockOf(P)
    const was = await disk(L)
    for (const whole of [s2, s1, s0] as Stock[]) {
      for (const part of STOCK) {
        const parts = { ...whole.parts }; delete parts[part]
        expect(await L.take({ rev: whole.rev, parts }), `${part} at revision ${whole.rev}`).toBe('incomplete')
        expect(await disk(L), `${part} at revision ${whole.rev}`).toBe(was)
      }
    }
    expect(L.rev).toBe(s1.rev)
    expect(await L.take(s2)).toBe('applied')
    expect(outcome(await exchange(L, cF, F, 'with the whole stock'))).toBe('went')
  }, 60_000)

  test('a new laptop object over the same store and note (the seed and the log come from outside): the revision in place and the comparison with the stock last taken are there again, and readiness the laptop earned before stays over a later stock', async () => {
    const { P, F, cF, cP } = await pair()
    const s = await stockOf(P)
    const unready = { ...s, parts: { ...s.parts, 'messages.ready': [] } }     // made here: the phone's own readiness is taken out
    const L0 = await Laptop.start(P.fill)
    await L0.take(unready)
    expect(outcome(await exchange(F, cP, L0, 'earned'))).toBe('went')
    const kept: Disk = L0.disk
    const L = await Laptop.over(P.fill, kept)
    expect(L.rev).toBe(s.rev)
    expect(await L.take(unready)).toBe('same')
    expect(await L.take({ ...unready, parts: { ...unready.parts, contacts: {} } })).toBe('conflict')
    ok(await P.h.setProfile({ name: 'P' }, at()))
    const later = await stockOf(P)
    expect(await L.take({ ...later, parts: { ...later.parts, 'messages.ready': [] } })).toBe('applied')
    expect((await L.read()).messages.ready).toHaveLength(1)
    expect(outcome(await exchange(L, cF, F, 'still ready'))).toBe('went')
  }, 60_000)

  test('the process is lost between the write of the store and the note beside it, and the same two stocks are offered again: the old one does nothing, the new one is taken again, and the laptop\'s state and note are then those of a laptop that was not interrupted', async () => {
    const { P, F, cF } = await pair()
    const L0 = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L0.take(s0)
    const control = await branch(L0)                                        // the same disk, never interrupted
    const again = await met(P, F)
    const s1 = await stockOf(P)
    expect(await control.take(s1)).toBe('applied')
    expect(await L0.take(s1, { lostAfterStore: true })).toBe('applied')
    const L = await Laptop.over(P.fill, L0.disk)
    expect(L.rev).toBe(s0.rev)                                              // the note is behind the store
    expect(await L.take(s0)).toBe('same')
    expect(await L.take(s1)).toBe('applied')
    // compared before anything else happens on either; the store's own version token is not part of it
    expect(JSON.stringify(sorted(await L.read()))).toBe(JSON.stringify(sorted(await control.read())))
    expect(L.disk.note).toEqual(control.disk.note)
    expect(outcome(await exchange(L, again.a, F, 'after taking it again'))).toBe('went')
    expect(cF).not.toBe(again.a)
  }, 60_000)

  test('what goes wrong there: with the store ahead of the note, a stock between the two is taken as new and puts the laptop back; a block that was in its store is gone and it writes to the blocked contact again', async () => {
    const { P, F, cF } = await pair()
    const L0 = await Laptop.start(P.fill)
    const s0 = await stockOf(P)
    await L0.take(s0)
    ok(await P.h.setProfile({ name: 'P' }, at()))
    const s1 = await stockOf(P)                                             // never offered before the loss
    ok(await P.h.block(cF, at()))
    const s2 = await stockOf(P)
    expect(s0.rev < s1.rev && s1.rev < s2.rev).toBe(true)
    expect(await L0.take(s2, { lostAfterStore: true })).toBe('applied')
    const L = await Laptop.over(P.fill, L0.disk)
    expect((await L.h.sendMessage(cF, 'x', at())).code).toBe('blocked')       // the store has the block
    expect(await L.take(s1)).toBe('applied')                                // the note knows s0 only
    expect(outcome(await exchange(L, cF, await copyOf(F), 'to the contact the phone blocked'))).toBe('went')
  }, 60_000)
})
