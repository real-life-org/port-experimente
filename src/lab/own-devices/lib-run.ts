// The steps of rule.ts against the published library (0.42.0, the real
// holder): two devices of one person over one seed, a friend, and a carrier
// that holds one copy. After every step the run reads what the rule's
// `seen` names, from the holders and the application's stores, never from
// the rule.
//
// The second device is a stand-in, because the library has no enrolment:
// a holder over the same seed and a copy of the first device's store, its
// clock 13 seconds ahead.
import { at, clk, copyOf, met, mk, ok, short, tick, type Person } from './fixture'
import { Device } from './device'
import type { Dev, Seen, SeenDevice } from './rule'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type World = { T: Device, L: Device, B: Person, contactOfB: string, contactOfA: string }

/** A with phone and laptop, friend B; they met before the laptop was copied. */
export async function world (fill: number): Promise<World> {
  const A = await mk(fill), B = await mk(fill + 1)
  const { a, b } = await met(A, B)
  if (((await A.read()) as any).codec !== 8) throw new Error('the holder state is not codec 8: not the library this run is for')
  return { T: new Device('T', A), L: new Device('L', await copyOf(A)), B, contactOfB: a.id, contactOfA: b.id }
}

const isAck = (o: any): boolean => short(o.type).startsWith('delivery-ack/')

/** Runs the steps and returns what is seen after each. Throws where a step cannot be taken as the rule says. */
export async function runAgainstLibrary (steps: string[], fill = 0x61): Promise<Seen[]> {
  const w = await world(fill)
  const dev = (x: string): Device => (x === 'T' ? w.T : w.L)
  let message: any = null         // the document B issued
  let offered: any = null         // waits at B for the carrier
  let copy: any = null            // the carrier's copy
  const acks: Partial<Record<Dev, any>> = {}     // waits in the device's outbox
  const sent: Partial<Record<Dev, any>> = {}     // on its way to B
  /** the library's acknowledgement goes into the outbox unless one waits, travels or was taken already */
  const owes = (x: Dev, outbound: any[]): void => {
    const ack = outbound.find(isAck)
    if (ack && !acks[x] && !sent[x] && !confirmed.includes(x)) acks[x] = ack
  }
  const confirmed: Dev[] = []
  let hint: string | null = null
  let reply: any = null
  let replyTaken = false
  const out: Seen[] = []

  const seenDevice = async (D: Device): Promise<SeenDevice> => {
    // the only line there can be is the message's, under its digest
    for (const id of D.conversation.keys()) if (id !== message?.digest) throw new Error(`${D.name} shows a line that is not the message: ${id}`)
    for (const m of await D.P.h.inbox()) if (m.id !== message?.digest) throw new Error(`${D.name} holds an inbox entry that is not the message: ${m.id}`)
    return seenOf(D)
  }
  const seenOf = async (D: Device): Promise<SeenDevice> => ({
    library: message !== null && D.took.has(message.digest),
    log: [...D.entries.values()].some((e) => e.body.kind === 'received'),
    inbox: (await D.P.h.inbox()).length,
    lines: D.conversation.size,
    unread: D.unread(),
    marked: D.mark > -Infinity,
    open: D.open(),
  })

  for (const step of steps) {
    const t = tick()
    if (step === 'B.issue') {
      message = ok(await w.B.h.sendMessage(w.contactOfA, 'hello', at(w.B))).outbound[0]
      offered = message
    } else if (step === 'carrier.store') {
      copy = offered; offered = null
    } else if (step === 'B.reissue') {
      // the library offers an unacknowledged message again when its next attempt is due
      const again = (await w.B.h.resume(clk(w.B, tick(60_000)))).outbound.find((o: any) => o.digest === message.digest)
      if (!again) throw new Error('B.reissue: the library does not offer the message again')
      offered = again
    } else if (step === 'B.accept') {
      const got = await w.B.h.receive(reply.envelope, clk(w.B, t))
      if (got.disposition !== 'unique') throw new Error(`B.accept: ${got.reason ?? got.disposition}`)
      if (!(await w.B.h.inbox()).some((m: any) => m.text === 'answer')) throw new Error('B.accept: the answer is not in B\'s inbox')
      replyTaken = true
    } else if (step === 'T.gone') {
      // nothing happens anywhere: the phone takes no step any more
    } else if (step === 'L.remove') {
      hint = w.L.newestOf('T') ?? 'never'
    } else if (step === 'L.issue') {
      reply = ok(await w.L.P.h.sendMessage(w.contactOfB, 'answer', at(w.L.P))).outbound[0]
    } else if (step.startsWith('learn:')) {
      dev(step[8]!).learn(dev(step[6]!))
    } else {
      const x = step[0] as Dev, D = dev(x)
      const [act] = step.slice(2).split(':')
      if (act === 'accept' || act === 'accept!') {
        // the first envelope is new to the library, every later one known
        const expected = D.took.has(copy.digest) ? 'duplicate-known' : 'unique'
        const got = await D.accept(copy, t, act === 'accept!')
        if ('refused' in got) throw new Error(`${step}: ${got.refused}`)
        if (got.disposition !== expected) throw new Error(`${step}: the library answers ${got.disposition}, not ${expected}`)
        owes(x, got.outbound)
      } else if (act === 'release') {
        copy = null
      } else if (act === 'ack') {
        sent[x] = acks[x]; delete acks[x]
      } else if (act === 'confirm') {
        const ack = sent[x] ?? acks[x]
        delete sent[x]; delete acks[x]
        const got = await w.B.h.receive(ack.envelope, clk(w.B, t))
        if (got.disposition !== 'unique') throw new Error(`${step}: B answers ${got.reason ?? got.disposition}`)
        confirmed.push(x); confirmed.sort()
      } else if (act === 'take.note') {
        await D.noteTaken()
      } else if (act === 'read.note') {
        D.noteRead()
      } else {
        // take, line!, clear, apply: one entry
        if (act === 'line!') D.breakTake = true
        const r = await D.step(t)
        const named = step.slice(step.indexOf(':') + 1)
        if (r.entry !== named) throw new Error(`${step}: the device applies ${r.entry}`)
        if ((act === 'line!') !== (r.broke === true)) throw new Error(`${step}: broke ${r.broke === true}`)
        if (r.waits !== undefined) throw new Error(`${step}: waits (${r.waits})`)
        owes(x, r.outbound)
      }
    }
    // what B shows for its message agrees with the acknowledgements it took
    if (message !== null) {
      const items = (await w.B.h.deliveryStatus(message.digest)).items
      if (items.length !== 1) throw new Error(`${step}: B holds ${items.length} delivery records for one message`)
      const status = items[0].status
      if ((status === 'delivered') !== (confirmed.length > 0)) throw new Error(`${step}: B shows ${status} with ${confirmed.length} acknowledgement(s) taken`)
    }
    out.push({ carrier: copy !== null, B: { confirmed: [...confirmed], replyTaken }, T: await seenDevice(w.T), L: await seenDevice(w.L), hint })
  }
  return out
}
