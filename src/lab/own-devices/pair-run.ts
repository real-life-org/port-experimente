// The steps of pair-rule.ts against the hand-over of pairing.ts and the
// published library (0.42.0): the phone is a real holder that founded its
// community and met a friend; the new device holds nothing until the human
// confirmed there, and then runs over what the phone handed it. After every
// step the run says what came of the step, what crossed a border, and reads
// what the rule's `seen` names: from the two devices' disks and stores, from
// the friend, from the service's application; never from the rule.
//
// What crosses is noted where it crosses, from the arguments and the result
// of that very call: at the phone's and the new device's entries of the
// hand-over, at the carrier, at the sorting of a following device. Whose a
// thing is, is found from the thing: a code by its text, a first word and
// an answer by the key in it, a package by its sealed content. Behind each
// note is the part itself (`inner`, `follow`); a test puts a faulty one
// there, and a faulty caller before the noted one.
//
// The clock moves in the step `time`, by a millisecond with every act (so
// that two acts never carry the same time) and by a second with every
// message the friend writes. The new device's clock is LATE seconds ahead.
import { InMemoryStore } from 'rltp-own-devices/testing'
import { Giver, Taker, comparison, giverDisk, readCodeText, takerDisk, type Bundle, type Clock, type Disk, type GiverDisk, type TakerDisk } from './pairing'
import { logIn, world as loginWorld, type World } from './login-run'
import { at as early, clk, ev, met, mk, ok, opts, short, type Person } from './fixture'
import { Device, type Entry, type Everything } from './device'
import { following, sorted } from './follow'
import { heldFor } from './login-adopt'
import { LATE, TICK, run, type Dev, type Phone, type Seen, type SeenDevice } from './pair-rule'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Doc = { digest: string, envelope: any, type: string }
export type PairWorld = {
  w: World, B: Person, contactOfB: string, contactOfA: string
  /** the phone's and the other phone's side of the hand-over: as the run reaches it (noted), and the part behind */
  T: { disk: Disk<GiverDisk>, giver: Giver, inner: Giver }
  E: { disk: Disk<GiverDisk>, giver: Giver, inner: Giver, D: Device | null }
  L: { disk: Disk<TakerDisk>, taker: Taker, inner: Taker }
  /** the following device's two parts (follow.ts) */
  follow: { following: typeof following, sorted: typeof sorted }
  /** what a device gives the carrier goes through here, noted */
  carrier: { give: (x: Dev, o: Doc, named: boolean) => Promise<void> }
  /** what the phone reads to pack */
  everything: (D: Device) => Promise<Everything>
  /** the messages the friend wrote, by name; the message an acknowledgement is for, by its digest */
  docs: Map<string, Doc>, ackFor: Map<string, string>
  trouble: string[]
}
export type Step = { outcome: string, calls: string[], after: Seen }

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url')
const isAck = (o: any): boolean => short(String(o?.type)).startsWith('delivery-ack/')
const isMessage = (o: any): boolean => short(String(o?.type)).startsWith('message/')
const bad = (got: any): boolean => got.disposition !== 'unique' && got.disposition !== 'duplicate-known'

/** Runs the steps and returns, for each, what came of it, what crossed and what is seen after it. A run the rule
 *  does not take is refused before anything is done. */
export async function runAgainstLibrary (steps: string[], o: { fill?: number, before?: (pw: PairWorld) => void | Promise<void>, then?: (pw: PairWorld) => Promise<void> } = {}): Promise<Step[]> {
  run(steps)
  const fill = o.fill ?? 0x61
  const w = await loginWorld(fill, LATE * 1000)
  const now = (): number => { w.pass(1); return w.now() }
  const at = (P: Person): any => opts(clk(P, now()))
  const clock: Record<'T' | 'E' | 'L', Clock> = { T: () => w.now(), E: () => w.now(), L: () => w.now() + LATE * 1000 }
  const crossed = w.crossed
  // the phone as the application does it: its community, and a friend it met
  const A = w.T.D.P, B = await mk(fill + 1)
  ok(await A.h.foundPersonalCommunity({ name: 'Ada' }, early(A)))
  const { a, b } = await met(A, B)
  const seeds: Record<Phone, string> = { T: b64(A.seed), E: '' }

  const notedGiver = (x: Phone): Giver => new Proxy({} as Giver, {
    get: (_t, name: string) => (...args: any[]) => {
      const inner = pw[x].inner as any
      if (name === 'scan') crossed.push({ k: 'scan', x, text: args[0] })
      if (name === 'bound') crossed.push({ k: 'bound', x, answer: args[0] })
      if (name === 'learn') crossed.push({ k: 'learn', x, report: args[0] })
      const r = inner[name](...args)
      if (name === 'send' && r.outcome === 'sent') { packages.set(r.sealed.ct, `${x}.${codeOfId(r.sealed.to)}`); crossed.push({ k: 'send', x, sealed: r.sealed }) }
      return r
    },
  })
  const notedTaker = (): Taker => new Proxy({} as Taker, {
    get: (_t, name: string) => (...args: any[]) => {
      const inner = pw.L.inner as any
      if (name === 'hear') crossed.push({ k: 'hear', greeting: args[0] })
      if (name === 'take') crossed.push({ k: 'take', sealed: args[0] })
      const r = inner[name](...args)
      if (name === 'show') return r.then((s: any) => { if (s.outcome === 'shown') { if (!codes.some((c) => c.text === s.text)) codes.push({ name: `c${codes.length + 1}`, text: s.text, id: readCodeText(s.text)?.id ?? '?' }); crossed.push({ k: 'show', text: s.text }) } return s })
      if (name === 'hear') return r.then((h: any) => { if (h.answer !== undefined) crossed.push({ k: 'answer', greeting: args[0], answer: h.answer }); return h })
      if (name === 'report') return r.then((report: any) => { if (report !== null) crossed.push({ k: 'report', report }); return report })
      return r
    },
  })
  const tDisk = giverDisk(), eDisk = giverDisk(), lDisk = takerDisk()
  const pw: PairWorld = {
    w, B, contactOfB: a.id, contactOfA: b.id,
    T: { disk: tDisk, giver: notedGiver('T'), inner: new Giver(tDisk, { main: true }) },
    E: { disk: eDisk, giver: notedGiver('E'), inner: new Giver(eDisk, { main: true }), D: null },
    L: { disk: lDisk, taker: notedTaker(), inner: new Taker(lDisk) },
    follow: { following, sorted },
    carrier: {
      // the carrier takes it and the friend picks it up; what the friend answers goes back to the device that gave
      async give (x, doc, named) {
        crossed.push({ k: named ? 'give' : 'again', x, o: doc })
        if (isMessage(doc)) sentBy.set(doc.digest, x)
        const got = await B.h.receive(doc.envelope, clk(B, now()))
        if (bad(got)) { pw.trouble.push(`the friend refuses ${x}'s ${short(doc.type)} (${got.reason ?? got.disposition})`); return }
        for (const back of got.outbound) {
          const P = w[x].D.P, mine = await P.h.receive(back.envelope, clk(P, now()))
          if (bad(mine)) { pw.trouble.push(`${x} refuses the friend's ${short(back.type)} (${mine.reason ?? mine.disposition})`); continue }
          for (const more of mine.outbound) await hands(x, [more], false)
        }
      },
    },
    everything: (D) => D.everything(),
    docs: new Map(), ackFor: new Map(), trouble: [],
  }
  await o.before?.(pw)

  /** what a device's holder handed out goes to the carrier; on a following device, sorted first. `named`: the
   *  rule names it at this step (acknowledgements a holder offers when it wakes, or to what is no message, are not) */
  async function hands (x: Dev, outbound: any[], named: boolean): Promise<void> {
    let give = outbound
    if (x === 'L') {
      const s = pw.follow.sorted(outbound)
      for (const h of s.held) crossed.push({ k: 'held', x, o: h })
      give = s.give
    }
    for (const doc of give) {
      if (!named && !isAck(doc) && !isMessage(doc) && x === 'L') pw.trouble.push(`L gives the carrier ${short(doc.type)}`)
      await pw.carrier.give(x, doc, isAck(doc) ? named && pw.ackFor.has(doc.digest) : true)
    }
  }

  const codes: Array<{ name: string, text: string, id: string }> = []
  const packages = new Map<string, string>(), sentBy = new Map<string, Dev>()
  /** what is on its way between the devices, by the phone's attempt the run handed it on for */
  const answers = new Map<string, unknown>(), onWire = new Map<string, unknown>()
  const code = (name: string): { name: string, text: string, id: string } => codes.find((c) => c.name === name)!
  const codeOfText = (text: unknown): string => codes.find((c) => c.text === text)?.name ?? '?'
  const codeOfId = (id: unknown): string => codes.find((c) => c.id === id)?.name ?? '?'
  /** the phone's attempt a key is of: read from the phones' own disks */
  const attemptOf = (key: unknown): { P: Phone, c: string } | null => {
    for (const P of ['T', 'E'] as const) for (const [id, at] of Object.entries(pw[P].disk.read().attempts)) if (at.key === key) return { P, c: codeOfId(id) }
    return null
  }
  const named = (x: { P: Phone, c: string } | null): string => (x === null ? '?' : `${x.P}.${x.c}`)
  const names: string[] = []
  const k = (did: string | null): string | null => {
    if (did === null) return null
    if (!names.includes(did)) names.push(did)
    return `k${names.indexOf(did) + 1}`
  }
  const nameOf = (digest: string): string => [...pw.docs].find(([, d]) => d.digest === digest)?.[0] ?? '?'

  /** What crossed, in the rule's words (`crosses` of pair-rule.ts); null: the rule does not name it. */
  const said = (c: Record<string, any>): string | null => {
    switch (c.k) {
      case 'show': return `L shows ${codeOfText(c.text)}`
      case 'scan': return `${c.x} reads ${codeOfText(c.text)}`
      case 'hear': { const of = attemptOf(c.greeting?.key), to = codeOfId(c.greeting?.to); return `L hears ${named(of)}${of !== null && of.c === to ? '' : `: for ${to}`}` }
      case 'answer': return `L answers ${named(attemptOf(c.greeting?.key))}: bound to ${attemptOf(c.answer?.key)?.P ?? '?'}`
      case 'bound': return `${c.x} is handed the answer to ${c.x}.${codeOfId(c.answer?.of)}: bound to ${attemptOf(c.answer?.key)?.P ?? '?'}`
      case 'send': return `${c.x} gives the package of ${packages.get(c.sealed?.ct) ?? '?'}`
      case 'take': return `L is handed the package of ${packages.get(c.sealed?.ct) ?? '?'}`
      case 'report': return `L reports ${codeOfId(c.report?.of)}`
      case 'learn': return c.report === null || c.report === undefined ? `${c.x} is handed no report` : `${c.x} is handed the report of ${codeOfId(c.report.of)}`
      case 'give': return isAck(c.o) ? `${c.x} acknowledges ${pw.ackFor.get(c.o.digest) ?? '?'}` : isMessage(c.o) ? `${c.x} gives the carrier a message` : `${c.x} gives the carrier ${short(c.o.type)}`
      case 'held': return `${c.x} holds back ${short(String(c.o?.type))}`
      case 'redeem': return (c.gave as string[]).map((id) => `the service hands out ${k(w.admitted.get(id) ?? null) ?? '?'} to the browser of ${String(c.binding).replace('browser of ', '')}`).join('; ') || null
      default: return null
    }
  }

  const device = (x: Dev): Device => w[x].D
  const wrap = (): void => { const P = w.L.D.P; P.h = pw.follow.following(P.h) }
  const seenDevice = async (x: Dev): Promise<SeenDevice> => {
    const D = device(x), state = ((await w[x].inner.read()) as any).state
    return {
      ident: k(heldFor(state, w.did)),
      inbox: (await D.P.h.inbox()).map((m: any) => nameOf(m.id)).sort(),
      lines: [...D.conversation.keys()].map(nameOf).sort(),
      unread: D.unread(), prompts: (await D.P.h.prompts()).length,
      entries: [...D.entries].map(([name, e]) => `${name === e.id ? name : `${name}: ${e.id}`}: ${e.body.kind}`).sort(),
      open: D.open(),
    }
  }
  const seenPhone = async (x: Phone): Promise<{ shows: Record<string, string>, values: string[] }> => {
    const shows: Record<string, string> = {}, values: string[] = []
    for (const [id, at] of Object.entries(pw[x].disk.read().attempts)) {
      const c = codeOfId(id), v = await pw[x].inner.value(id)
      shows[c] = pw[x].inner.shows()[id]!
      // the value it shows is the one of this code and this phone's key
      if (v !== null) values.push(v === await comparison(at.text, at.key) ? c : `${c}: ?`)
    }
    return { shows, values }
  }
  const whose = (seed: unknown): Phone | null => (seed === seeds.T ? 'T' : seed === seeds.E && seeds.E !== '' ? 'E' : null)

  const out: Step[] = []
  let waiting: any[] = []       // what the phone's holder handed out and the phone has not given to the carrier
  for (const step of steps) {
    let outcome = ''
    const mark = crossed.length
    pw.trouble = []
    const m = /^L\.(hear|take):([TE])\.(c\d+)$/.exec(step)
    // a step that cannot be done here (after a fault, a device may not be what the rule takes it for) is not an
    // error of the run: what it broke on is its outcome
    try {
      if (step === 'time') w.pass(TICK * 1000)
      else if (m) {
        const P = m[2] as Phone, c = code(m[3]!)
        if (m[1] === 'hear') {
          const heard = await pw.L.taker.hear(pw[P].giver.greet(c.id), clock.L) as any
          // the answer is on its way to the phone whose first word it is for
          if (heard.answer !== undefined) answers.set(`${P}.${c.name}`, heard.answer)
          outcome = heard.outcome
        } else outcome = (await pw.L.taker.take(onWire.get(`${P}.${c.name}`), clock.L)).outcome
      } else if (step.startsWith('learn:')) device(step[8] as Dev).learn(device(step[6] as Dev))
      else if (step === 'B.invite') {
        const g = ev(ok(await B.h.foundGroup({ name: 'Garden' }, at(B))), 'group.founded')[0].groupId
        for (const doc of ok(await B.h.invite(g, pw.contactOfA, at(B))).outbound) {
          const got = await A.h.receive(doc.envelope, clk(A, now()))
          if (bad(got)) pw.trouble.push(`T refuses the invitation (${got.reason ?? got.disposition})`)
          else await hands('T', got.outbound, false)
        }
      } else if (step.startsWith('B.issue:')) {
        const name = step.slice(8)
        // (a message's place in the conversation is a time in whole seconds: no two are written in the same one)
        w.pass(1000)
        pw.docs.set(name, ok(await B.h.sendMessage(pw.contactOfA, name, at(B))).outbound[0])
      } else if (step[0] === 'T' || step[0] === 'E') {
        const x = step[0] as Phone, [act, arg] = step.slice(2).split(':') as [string, string]
        const G = pw[x].giver, c = arg === undefined ? undefined : code(arg)
        if (x === 'E' && pw.E.D === null) { const P = await mk(fill + 2); pw.E.D = new Device('E', P); seeds.E = b64(P.seed) }
        const D = x === 'T' ? device('T') : pw.E.D!
        if (act === 'scan') outcome = (await G.scan(c!.text, clock[x], true)).outcome
        else if (act === 'bound') {
          outcome = (await G.bound(answers.get(`${x}.${c!.name}`), clock[x])).outcome
        } else if (act === 'release') outcome = G.release(c!.id, clock[x])
        else if (act === 'admit') {
          // first the entry, then the stage; the entry only where the stage is to change
          if (pw[x].inner.shows()[c!.id] === 'released') D.noteAdmitted(readCodeText(c!.text)!.device, c!.id)
          outcome = G.admit(c!.id)
        } else if (act === 'pack') {
          outcome = await G.pack(c!.id, async (): Promise<Bundle> => {
            const all = await pw.everything(D)
            return { seed: seeds[x], as: x === 'T' ? 'Ada' : 'Eve', state: all.state, log: all.log, applied: all.applied, app: all.app, head: all.head }
          })
        } else if (act === 'send') {
          const sent = G.send(c!.id, clock[x])
          if (sent.outcome === 'sent') onWire.set(`${x}.${c!.name}`, sent.sealed)
          outcome = sent.outcome
        }
        else if (act === 'learn') outcome = await G.learn(await pw.L.taker.report())
        else if (act === 'stop') w.T.end()
        else if (act === 'restart') { await w.T.restart(); pw.T.inner = new Giver(pw.T.disk, { main: true }) } else if (act === 'trust') waiting.push(...ok(await A.h.trust(pw.contactOfB, at(A))).outbound)
        else if (act === 'wake') {
          const res = await device('T').P.h.resume(clk(device('T').P, now()))
          const due = [...waiting, ...res.outbound]
          waiting = []
          await hands('T', due.filter((d) => !isAck(d)), true)
          await hands('T', due.filter(isAck), false)
          outcome = 'awake'
        } else outcome = await deviceStep('T', act, arg)
      } else if (step[0] === 'L') {
        const [act, arg] = step.slice(2).split(':') as [string, string]
        const D = device('L')
        if (act === 'show') outcome = (await pw.L.taker.show(clock.L)).outcome
        else if (act === 'confirm') outcome = pw.L.taker.confirm().outcome
        else if (act === 'decline') outcome = pw.L.taker.decline()
        else if (act === 'stop') w.L.end()
        else if (act === 'restart') { await w.L.restart(); pw.L.inner = new Taker(pw.L.disk); if (w.L.D.from !== null) wrap() } else if (act === 'start') {
          // the application's start: from what the human confirmed, and nothing else
          const held = pw.L.taker.confirmed()
          if (D.from !== null) outcome = 'started'
          else if (held === null) outcome = 'nothing'
          else {
            const bundle = held.bundle, key = held.device
            const all = { state: bundle.state, log: bundle.log as Entry[], applied: bundle.applied, app: bundle.app as Everything['app'], head: bundle.head }
            if (!Device.admits(all.log, held.id, key)) outcome = 'not-admitted'
            else {
              if (bundle.seed !== seeds.T) throw new Error('L.start: the run does not follow a device over another seed')
              // the holder's store (a device that began from nothing holds nothing there); then the process over it,
              // and the device from the rest
              const store = (await w.L.inner.read()) as any
              ok(await (w.L.inner as InMemoryStore).commit(store.version, bundle.state as any))
              await w.L.restart()
              outcome = w.L.D.begin(all, held.id, key) === 'begun' ? 'started' : 'not-admitted'
              wrap()
            }
          }
        } else if (act === 'wake') {
          const res = await D.P.h.resume(clk(D.P, now()))
          if (D.from === null) {
            // a device that is not one yet: its start paths give nothing, and it picks nothing up
            outcome = 'nothing'
            if (res.outbound.length) outcome += `: hands out ${res.outbound.map((d: any) => short(d.type)).join(', ')}`
            for (const [name, doc] of pw.docs) if (!bad(await D.P.h.receive(doc.envelope, clk(D.P, now())))) outcome += `: takes ${name}`
            if ((await D.P.h.inbox()).length || (await D.P.h.contacts()).length) outcome += ': holds something'
          } else {
            await hands('L', res.outbound.filter((d: any) => !isAck(d)), true)
            await hands('L', res.outbound.filter(isAck), false)
            outcome = 'awake'
          }
        } else if (act === 'locked') {
          const h = D.P.h, before = JSON.stringify(await w.L.inner.read()), n = crossed.length
          const prompt = (await h.prompts())[0]
          const r = arg === 'show' ? await h.show(at(D.P)) : arg === 'scan' ? await h.scan('card', at(D.P)) : arg === 'trust' ? await h.trust(pw.contactOfB, at(D.P))
            : arg === 'foundGroup' ? await h.foundGroup({ name: 'Shed' }, at(D.P)) : arg === 'setProfile' ? await h.setProfile({ name: 'Ada L.' }, at(D.P)) : await h.decide(prompt.id, 'accept', at(D.P))
          outcome = r?.ok === false && r.code === 'following-device' ? 'locked' : `not locked: ${JSON.stringify(r)?.slice(0, 80)}`
          if (JSON.stringify(await w.L.inner.read()) !== before) outcome += ': the store changed'
          if (r?.outbound?.length || crossed.length !== n) outcome += ': something left'
        } else outcome = await deviceStep('L', act, arg)
      } else throw new Error(`${step}: not a step`)
    } catch (err) { outcome = `breaks: ${(err as Error).message}` }

    /** a step of a device of the person beside the hand-over */
    async function deviceStep (x: Dev, act: string, arg: string): Promise<string> {
      const D = device(x), P = D.P
      if (act === 'accept' || act === 'accept!') {
        const doc = pw.docs.get(arg)!
        const got = await D.accept(doc, now(), act === 'accept!')
        if ('refused' in got) return 'refused'
        for (const ack of got.outbound.filter(isAck)) if (!pw.ackFor.has(ack.digest)) pw.ackFor.set(ack.digest, arg)
        // a process that ended before the entry gave nothing to the carrier
        if (act === 'accept') await hands(x, got.outbound, true)
        return got.disposition
      }
      if (act === 'take' || act === 'read') {
        const e = act === 'take' ? await D.noteTaken() : D.noteRead()
        const r = await D.step(now())
        await hands(x, r.outbound, true)
        return r.entry === e.id && r.waits === undefined && r.broke !== true ? '' : `the device applies ${r.entry}`
      }
      if (act === 'apply') {
        const r = await D.step(now())
        if (r.entry === null) return 'nothing to apply'
        const body = D.entries.get(r.entry)!.body
        if (body.kind === 'received') for (const ack of r.outbound.filter(isAck)) if (!pw.ackFor.has(ack.digest)) pw.ackFor.set(ack.digest, nameOf(body.digest))
        await hands(x, r.outbound, true)
        return `${r.entry}: ${r.waits !== undefined ? `waits: ${r.waits}` : body.kind === 'received' ? r.disposition : body.kind === 'login' ? D.judged.get(r.entry)?.kind : 'done'}`
      }
      if (act === 'answer') {
        const sent = await P.h.sendMessage(pw.contactOfB, `answer from ${x}`, at(P))
        if (sent.ok !== true) return `not sent: ${sent.code ?? sent.reason}`
        await hands(x, sent.outbound, true)
        return ''
      }
      if (act === 'login') {
        const r = await logIn(w, x)
        await D.noteLogins()
        return r.handed?.kind === 'login' ? `session as ${k(r.handed.did)}` : `no session: ${JSON.stringify(r.opened?.ok === false ? r.opened : r.decision)?.slice(0, 80)}`
      }
      throw new Error(`${step}: not a step`)
    }

    const disk = pw.L.disk.read(), stands = pw.L.inner.stands(), value = await pw.L.inner.value()
    // whose value the new device shows: the attempt of a phone whose code and key give this value
    let valueOf: string | null = null
    if (value !== null) {
      valueOf = '?'
      for (const P of ['T', 'E'] as const) for (const [id, at] of Object.entries(pw[P].disk.read().attempts)) if (await comparison(at.text, at.key) === value && (disk.code ?? disk.pending ?? disk.active)?.text === at.text) valueOf = `${P}.${codeOfId(id)}`
    }
    const heard: Dev[] = []
    for (const msg of await B.h.inbox()) { const x = sentBy.get(msg.id); if (x !== undefined && !heard.includes(x)) heard.push(x) }
    const delivered: string[] = []
    for (const [name, doc] of pw.docs) if ((await B.h.deliveryStatus(doc.digest)).items[0]?.status === 'delivered') delivered.push(name)
    const sessions: Partial<Record<Dev, string>> = {}
    for (const x of ['T', 'L'] as const) if (w.app.sessions.has(x)) sessions[x] = k(w.app.sessions.get(x)!)!
    const T = await seenPhone('T'), E = await seenPhone('E')
    out.push({
      outcome: pw.trouble.length ? `${outcome}: ${pw.trouble.join('; ')}` : outcome,
      calls: crossed.slice(mark).map(said).filter((x): x is string => x !== null),
      after: {
        T: { ...T, device: await seenDevice('T') }, E,
        L: {
          code: stands.code === null ? null : codeOfId(stands.code), value: valueOf,
          asks: disk.pending === null ? null : whose(disk.pending.bundle.seed) ?? ('?' as Phone), active: disk.active === null ? null : whose(disk.active.bundle.seed) ?? ('?' as Phone),
          device: device('L').from === null ? null : await seenDevice('L'),
        },
        wire: [...new Set(packages.values())].sort(),
        B: { delivered: delivered.sort(), heard: heard.sort(), trusted: (await B.h.contacts())[0]?.trust?.received === true },
        S: { accounts: [...w.app.accounts].map((d) => k(d)!).sort(), sessions },
      },
    })
  }
  await o.then?.(pw)
  return out
}
