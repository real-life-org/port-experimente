// The steps of pair-rule.ts against the hand-over of pairing.ts and the
// published library (0.42.0): the phone is a real holder that founded its
// community and met a friend; the new device is over a seed of its own and
// holds nothing until the human confirmed there, and then runs over the
// seed and the state the phone handed it. After every step the run says
// what came of the step, what crossed a border, and reads what the rule's
// `seen` names: from the two devices' disks and stores, from what the new
// device shows the human, from the friend, from the service's application;
// never from the rule.
//
// What crosses is noted where it crosses, from the arguments and the result
// of that very call: at the phone's and the new device's entries of the
// hand-over, at the carrier, at the sorting of a following device. Whose a
// thing is, is found from the thing: a code by its text, a first word and
// an answer by the key in it, a package by its sealed content. A name in
// what is seen says two things, the place that was asked and what was
// found there; where they differ, both are said. Behind each note is the
// part itself (`inner`, `follow`, `everything`); a test puts a faulty one
// there, and a faulty caller before the noted one.
//
// Two clocks, apart. The clock a code ends by moves in the step `time` and
// nowhere else, by exactly what the step says; the new device's is LATE
// seconds ahead of the phones'. Reading it does not move it. The time the
// person's holders and the service are given is that same time, and
// nothing else moves it either: a holder's next attempt is due by it. The
// friend has a clock of its own, an hour behind and a second further with
// every message it writes (a message's place in the conversation is the
// second it was written in, and no two are written in the same one).
import { createHolder, seedKeys } from 'rltp-own-devices'
import { InMemoryStore } from 'rltp-own-devices/testing'
import { Giver, Taker, comparison, giverDisk, readCodeText, takerDisk, type Bundle, type Clock, type Disk, type GiverDisk, type TakerDisk } from './pairing'
import { APP_LINK, logIn, world as loginWorld, type World } from './login-run'
import { at as early, clk, ev, met, mk, ok, opts, short, type Person } from './fixture'
import { Device, type Entry, type Everything } from './device'
import { following, sorted } from './follow'
import { heldFor } from './login-adopt'
import { LATE, run, type Dev, type Phone, type Seen, type SeenDevice } from './pair-rule'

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
  /** the messages the friend wrote, by name, with the second each was written in; the message an
   *  acknowledgement is for, by its digest */
  docs: Map<string, Doc>, written: Map<string, number>, ackFor: Map<string, string>
  trouble: string[]
}
export type Step = { outcome: string, calls: string[], after: Seen }

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url')
/** names in the order of their numbers (m2 before m10), as the rule lists messages */
const byName = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true })
const isAck = (o: any): boolean => short(String(o?.type)).startsWith('delivery-ack/')
const isMessage = (o: any): boolean => short(String(o?.type)).startsWith('message/')
const bad = (got: any): boolean => got.disposition !== 'unique' && got.disposition !== 'duplicate-known'
/** a place and what was found there: the name alone where they agree */
const found = (place: string, is: string | undefined): string => (is === place ? place : `${place}: ${is ?? '?'}`)

/** Runs the steps and returns, for each, what came of it, what crossed and what is seen after it. A run the rule
 *  does not take is refused before anything is done. */
export async function runAgainstLibrary (steps: string[], o: { fill?: number, before?: (pw: PairWorld) => void | Promise<void>, then?: (pw: PairWorld) => Promise<void> } = {}): Promise<Step[]> {
  // every step is read once, by the rule's reader; the run is given what was read, and takes the text up nowhere
  const plan = run(steps).slice(1).map((r) => r.step!)
  const fill = o.fill ?? 0x61
  // (the new device's seed is its own: what it is after the pairing, it is by what it was handed)
  const w = await loginWorld(fill, LATE * 1000, fill + 7)
  const now = (): number => w.now()
  /** the friend's clock: an hour behind, and a second on with every message it wrote */
  let wrote = 0
  const friends = (): number => w.now() - 3_600_000 + wrote * 1000
  const at = (P: Person): any => opts(clk(P, P === B ? friends() : now()))
  /** the time the steps `time` let pass, and nothing else: what a code ends by */
  const began = w.now()
  let passed = 0
  const clock: Record<'T' | 'E' | 'L', Clock> = { T: () => began + passed, E: () => began + passed, L: () => began + passed + LATE * 1000 }
  const crossed = w.crossed
  // the phone as the application does it: its community, and a friend it met
  const A = w.T.D.P, B = await mk(fill + 1)
  ok(await A.h.foundPersonalCommunity({ name: 'Ada' }, early(A)))
  const { a, b } = await met(A, B)
  const seeds: Record<Phone, string> = { T: b64(A.seed), E: '' }
  // every write of the new device's store that makes a person's holder of one that was nobody's: an import
  let imports = 0
  {
    const store = w.L.inner as any, commit = store.commit.bind(store)
    store.commit = async (version: unknown, next: any) => {
      const was = ((await store.read()) as any)?.state?.register?.community, r = await commit(version, next)
      if (r.ok && was === null && next?.register?.community != null) imports++
      return r
    }
  }
  /** what the new device's holder is given beside its store and its keys, as the world made it */
  const ports = (w.L.D as any).logins as { transport: unknown, now: () => number }

  const notedGiver = (x: Phone): Giver => new Proxy({} as Giver, {
    get: (_t, name: string) => (...args: any[]) => {
      const inner = pw[x].inner as any
      if (name === 'scan') crossed.push({ k: 'scan', x, text: args[0] })
      if (name === 'bound') crossed.push({ k: 'bound', x, answer: args[0] })
      if (name === 'learn') crossed.push({ k: 'learn', x, report: args[0] })
      const r = inner[name](...args)
      if (name === 'send' && r.outcome === 'sent') crossed.push({ k: 'send', x, asked: args[0], sealed: r.sealed })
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
        const got = await B.h.receive(doc.envelope, clk(B, friends()))
        if (bad(got)) { pw.trouble.push(`the friend refuses ${x}'s ${short(doc.type)} (${got.reason ?? got.disposition})`); return }
        for (const back of got.outbound) {
          const P = w[x].D.P, mine = await P.h.receive(back.envelope, clk(P, now()))
          if (bad(mine)) { pw.trouble.push(`${x} refuses the friend's ${short(back.type)} (${mine.reason ?? mine.disposition})`); continue }
          await hands(x, mine.outbound, false)
        }
      },
    },
    everything: (D) => D.everything(),
    docs: new Map(), written: new Map(), ackFor: new Map(), trouble: [],
  }
  await o.before?.(pw)

  /** What a device's holder handed out goes to the carrier; on a following device, sorted first: every document
   *  the holder handed out is either given or held back, and nothing else is. `named`: the rule names it at
   *  this step (of acknowledgements only those for a message the friend wrote in this run). */
  async function hands (x: Dev, outbound: any[], named: boolean): Promise<void> {
    let give = outbound
    if (x === 'L') {
      const s = pw.follow.sorted(outbound)
      for (const h of s.held) crossed.push({ k: 'held', x, o: h, holders: outbound.includes(h) })
      for (const doc of outbound) if (!s.give.includes(doc) && !s.held.includes(doc)) pw.trouble.push(`L's ${short(doc.type)} is neither given nor held back`)
      for (const doc of s.give) if (!outbound.includes(doc)) pw.trouble.push(`L gives a ${short(String(doc?.type))} its holder did not hand out`)
      give = s.give
    }
    // (the order is the device's to choose: first what is no acknowledgement, as the holder handed it out; then
    // the acknowledgements, in the order of their messages)
    give = [...give.filter((d) => !isAck(d)), ...give.filter(isAck).sort((x, y) => (pw.ackFor.get(x.digest) ?? '').localeCompare(pw.ackFor.get(y.digest) ?? '', undefined, { numeric: true }))]
    for (const doc of give) await pw.carrier.give(x, doc, isAck(doc) ? pw.ackFor.has(doc.digest) : named || x === 'L')
  }

  const codes: Array<{ name: string, text: string, id: string }> = []
  /** every sealed content a phone ever gave, by itself: the phone's attempt it is of, and which of that attempt's */
  const packages = new Map<string, string>(), sentBy = new Map<string, Dev>()
  /** a package as it is: whom it says it is for, and its sealed content */
  const print = (sealed: any): string => `${sealed?.to}.${sealed?.iv}.${sealed?.ct}`
  /** what is on its way between the devices, by the phone's attempt the run handed it on for */
  const answers = new Map<string, unknown>(), onWire = new Map<string, unknown>()
  const code = (name: string): { name: string, text: string, id: string } => codes.find((c) => c.name === name)!
  const codeOfText = (text: unknown): string => codes.find((c) => c.text === text)?.name ?? '?'
  const codeOfId = (id: unknown): string => codes.find((c) => c.id === id)?.name ?? '?'
  /** the phone's attempt a key is of: read from the phones' own disks */
  const attemptOf = (key: unknown): string | undefined => {
    for (const P of ['T', 'E'] as const) for (const [id, at] of Object.entries(pw[P].disk.read().attempts)) if (at.key === key) return `${P}.${codeOfId(id)}`
    return undefined
  }
  const names: string[] = []
  const k = (did: string | null): string | null => {
    if (did === null) return null
    if (!names.includes(did)) names.push(did)
    return `k${names.indexOf(did) + 1}`
  }
  const nameOf = (digest: string): string => [...pw.docs].find(([, d]) => d.digest === digest)?.[0] ?? '?'
  const whenOf = (time: number): string => [...pw.written].find(([, t]) => t === time)?.[0] ?? `? (${time})`

  /** What crossed, in the rule's words (`crosses` of pair-rule.ts); null: the rule does not name it. */
  const said = (c: Record<string, any>): string | null => {
    switch (c.k) {
      case 'show': return `L shows ${codeOfText(c.text)}`
      case 'scan': return `${c.x} reads ${codeOfText(c.text)}`
      // a first word: the attempt its key is of, and the code it is addressed to
      case 'hear': { const of = attemptOf(c.greeting?.key), to = codeOfId(c.greeting?.to); return `L hears ${of ?? '?'}${of !== undefined && of.endsWith(`.${to}`) ? '' : `: for ${to}`}` }
      // an answer: the first word it answers, the attempt it is signed for, the attempt the key in it is of
      case 'answer': { const to = attemptOf(c.greeting?.key) ?? '?', of = codeOfId(c.answer?.of); return `L answers ${to}${to.endsWith(`.${of}`) ? '' : `: for ${of}`}: bound to ${attemptOf(c.answer?.key) ?? '?'}` }
      case 'bound': return `${c.x} is handed the answer to ${c.x}.${codeOfId(c.answer?.of)}: bound to ${attemptOf(c.answer?.key) ?? '?'}`
      // a package given: the attempt that was asked for, and whose the sealed content is
      case 'send': return `${c.x} gives the package of ${found(`${c.x}.${codeOfId(c.asked)}`, packages.get(print(c.sealed)))}`
      case 'take': return `L is handed the package of ${packages.get(print(c.sealed)) ?? '?'}`
      case 'report': return `L reports ${codeOfId(c.report?.of)}`
      case 'learn': return c.report === null || c.report === undefined ? `${c.x} is handed no report` : `${c.x} is handed the report of ${codeOfId(c.report.of)}`
      case 'give': return isAck(c.o) ? `${c.x} acknowledges ${pw.ackFor.get(c.o.digest) ?? '?'}` : isMessage(c.o) ? `${c.x} gives the carrier a message` : `${c.x} gives the carrier ${short(c.o.type)}`
      case 'held': return `${c.x} holds back ${c.holders ? short(String(c.o?.type)) : '? (not what its holder handed out)'}`
      case 'redeem': return (c.gave as string[]).map((id) => `the service hands out ${k(w.admitted.get(id) ?? null) ?? '?'} to the browser of ${String(c.binding).replace('browser of ', '')}`).join('; ') || null
      default: return null
    }
  }

  const device = (x: Dev): Device => w[x].D
  /** A device's process ends: its holder is closed (every entry of it refuses from then on), and what the device
   *  showed is gone. Whether a process runs is read from its holder. */
  async function ends (x: Dev): Promise<void> { await w[x].D.P.h.close(); w[x].end() }
  const runs = (x: Dev): boolean => w[x].D.P.h.closed !== true
  /** the holder to read a device's store by: its own while its process runs; else one made for the reading */
  async function reading<T> (x: Dev, read: (h: any) => Promise<T>): Promise<T> {
    const P = w[x].D.P
    if (runs(x)) return read(P.h)
    const h = await createHolder({ store: w[x].inner, keys: seedKeys(P.seed) } as any, { modules: [], invariants: true } as any) as any
    try { return await read(h) } finally { await h.close() }
  }
  /** the new device's process over what it was handed: a holder over the handed seed, reached as a following device */
  async function over (seed: Uint8Array): Promise<Person> {
    const store = w.L.inner
    const h = await createHolder({ store, keys: seedKeys(seed) } as any, { modules: [], invariants: true, login: { transport: ports.transport, now: ports.now, appLink: APP_LINK } } as any)
    return { h: pw.follow.following(h), store, seed, fill, late: LATE * 1000, read: async () => ((await store.read()) as any).state } as Person
  }
  /** The new device's start, as its application takes it up whenever its process runs: from what the human
   *  confirmed and nothing else. First the holder's store, where that still holds nothing; then the device.
   *  `breaks`: the process ends between the two. */
  async function startL (breaks = false): Promise<string> {
    const held = pw.L.taker.confirmed()
    if (device('L').from !== null) return 'started'
    if (held === null) return 'nothing'
    const bundle = held.bundle
    const all = { state: bundle.state, log: bundle.log as Entry[], applied: bundle.applied, app: bundle.app as Everything['app'], head: bundle.head }
    if (!Device.admits(all.log, held.id, held.device)) return 'not-admitted'
    if (bundle.seed !== seeds.T) throw new Error('the run does not follow a device over a stranger\'s identity')
    const store = (await w.L.inner.read()) as any
    // (a holder that never was a person's has no community; one that began from a phone's state has the phone's)
    if (store.state?.register?.community === null) ok(await (w.L.inner as InMemoryStore).commit(store.version, bundle.state as any))
    if (breaks) { await ends('L'); return '' }
    const seed = new Uint8Array(Buffer.from(bundle.seed, 'base64url'))
    const D = new Device('L', await over(seed), { store: w.L.inner, keys: seedKeys(seed) as any, transport: ports.transport as any, now: ports.now, appLink: APP_LINK })
    const began = D.begin(all, held.id, held.device)
    if (began === 'begun') w.L.D = D
    return began === 'begun' ? 'started' : began
  }

  const seenDevice = async (x: Dev): Promise<SeenDevice> => {
    const D = device(x), state = ((await w[x].inner.read()) as any).state
    const says = (e: Entry): string => {
      const body = e.body
      if (body.kind === 'received') return `received ${nameOf(body.digest)}`
      // (the messages of one taking, by name: the entry lists them by digest)
      if (body.kind === 'taken') return `taken ${body.ids.map(nameOf).sort(byName).join('+')}`
      if (body.kind === 'read') return `read ${whenOf(body.upTo)}`
      if (body.kind === 'login') return `login ${k((body.hint as any)?.log?.[0]?.state?.id ?? null) ?? '?'}`
      // whose key it admits: the new device's, where it is the key in the code of that attempt
      const c = codes.find((x) => x.id === body.attempt)
      return `admitted ${c !== undefined && readCodeText(c.text)?.device === body.device ? 'L' : '?'} by ${c?.name ?? '?'}`
    }
    return {
      ident: k(heldFor(state, w.did)),
      inbox: (await reading<any[]>(x, (h) => h.inbox())).map((m: any) => nameOf(m.id)).sort(byName),
      // a line by its message's name, where it carries the text and the second that message was written with
      lines: [...D.conversation].map(([id, line]) => { const name = nameOf(id); return line.text === name && line.at === pw.written.get(name) ? name : `${name}: "${line.text}" at ${whenOf(line.at)}` }).sort(byName),
      mark: D.mark === -Infinity ? null : whenOf(D.mark),
      unread: D.unread(), prompts: (await reading<any[]>(x, (h) => h.prompts())).length,
      entries: [...D.entries].map(([name, e]) => `${found(name, e.id)}: ${says(e)}`).sort(),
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
  const whose = (seed: unknown): Phone => (seed === seeds.T ? 'T' : seed === seeds.E && seeds.E !== '' ? 'E' : '?' as Phone)

  const out: Step[] = []
  let waiting: any[] = []       // what the phone's holder handed out and the phone has not given to the carrier
  for (const p of plan) {
    const step = p.text
    let outcome = ''
    const mark = crossed.length
    pw.trouble = []
    // a step that cannot be done here (after a fault, a device may not be what the rule takes it for) is not an
    // error of the run: what it broke on is its outcome
    try {
      if (p.act === 'time') { const ms = p.seconds! * 1000; passed += ms; w.pass(ms) } else if (p.act === 'hear' || p.act === 'handed') {
        const P = p.from as Phone, c = code(p.arg)
        if (p.act === 'hear') {
          const heard = await pw.L.taker.hear(pw[P].giver.greet(c.id), clock.L) as any
          // the answer is on its way to the phone whose first word it is for
          if (heard.answer !== undefined) answers.set(`${P}.${c.name}`, heard.answer)
          outcome = heard.outcome
        } else outcome = (await pw.L.taker.take(onWire.get(`${P}.${c.name}`), clock.L)).outcome
      } else if (p.act === 'learn') device(p.who as Dev).learn(device(p.from as Dev))
      else if (p.who === 'B' && p.act === 'invite') {
        const g = ev(ok(await B.h.foundGroup({ name: 'Garden' }, at(B))), 'group.founded')[0].groupId
        for (const doc of ok(await B.h.invite(g, pw.contactOfA, at(B))).outbound) {
          const P = device('T').P, got = await P.h.receive(doc.envelope, clk(P, now()))
          if (bad(got)) pw.trouble.push(`T refuses the invitation (${got.reason ?? got.disposition})`)
          else await hands('T', got.outbound, true)
        }
      } else if (p.who === 'B') {
        const name = p.arg
        wrote += 1
        const o = at(B)
        pw.docs.set(name, ok(await B.h.sendMessage(pw.contactOfA, name, o)).outbound[0])
        pw.written.set(name, Math.floor(o.when / 1000) * 1000)
      } else if (p.who === 'T' || p.who === 'E') {
        const x = p.who, act = p.act, arg = p.arg
        const G = pw[x].giver, c = /^c\d+$/.test(arg) ? code(arg) : undefined
        if (x === 'E' && pw.E.D === null) { const P = await mk(fill + 2); pw.E.D = new Device('E', P); seeds.E = b64(P.seed) }
        const D = x === 'T' ? device('T') : pw.E.D!
        if (act === 'scan') outcome = (await G.scan(c!.text, clock[x], true)).outcome
        else if (act === 'bound') outcome = (await G.bound(answers.get(`${x}.${c!.name}`), clock[x])).outcome
        else if (act === 'release') outcome = G.release(c!.id, clock[x])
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
        } else if (act === 'report') outcome = await G.learn(await pw.L.taker.report())
        else if (act === 'stop') await ends('T')
        else if (act === 'restart') { await w.T.restart(); pw.T.inner = new Giver(pw.T.disk, { main: true }) } else if (act === 'trust') waiting.push(...ok(await D.P.h.trust(pw.contactOfB, at(D.P))).outbound)
        else if (act === 'wake') {
          const res = await D.P.h.resume(clk(D.P, now()))
          const due = [...waiting, ...res.outbound]
          waiting = []
          await hands('T', due, true)
          outcome = 'awake'
        } else outcome = await deviceStep('T', act, arg)
      } else {
        const act = p.act, arg = p.arg
        const D = device('L')
        if (act === 'show') outcome = (await pw.L.taker.show(clock.L)).outcome
        else if (act === 'confirm') outcome = pw.L.taker.confirm().outcome
        else if (act === 'decline') outcome = pw.L.taker.decline()
        else if (act === 'stop') await ends('L')
        else if (act === 'start') outcome = await startL()
        else if (act === 'start!') { const r = await startL(true); if (r !== '') { await ends('L'); outcome = `the start did not get to the middle: ${r}` } } else if (act === 'restart') {
          pw.L.inner = new Taker(pw.L.disk)
          // a device that began runs over its seed again; one that did not takes its start up first, where
          // something is confirmed, and says what came of it
          if (D.from !== null) w.L.D = D.again(await over(D.P.seed))
          else { await w.L.restart(); if (pw.L.taker.confirmed() !== null) outcome = await startL() }
        } else if (act === 'wake') {
          const res = await D.P.h.resume(clk(D.P, now()))
          if (D.from === null) {
            // a device that is not one yet: its start paths give nothing, and it picks nothing up
            outcome = 'nothing'
            if (res.outbound.length) outcome += `: hands out ${res.outbound.map((d: any) => short(d.type)).join(', ')}`
            for (const [name, doc] of pw.docs) if (!bad(await D.P.h.receive(doc.envelope, clk(D.P, now())))) outcome += `: takes ${name}`
            if ((await D.P.h.inbox()).length || (await D.P.h.contacts()).length) outcome += ': holds something'
          } else {
            await hands('L', res.outbound, true)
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
      }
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
        if (act === 'accept') await hands(x, got.outbound, true); else await ends(x)
        return got.disposition
      }
      // the entry stands and the process ended before it was applied
      if (act === 'take!') { await D.noteTaken(); await ends(x); return '' }
      if (act === 'read!') { D.noteRead(); await ends(x); return '' }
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
      if (act === 'login' || act === 'login!') {
        const r = await logIn(w, x)
        if (act === 'login') await D.noteLogins(); else await ends(x)
        return r.handed?.kind === 'login' ? `session as ${k(r.handed.did)}` : `no session: ${JSON.stringify(r.opened?.ok === false ? r.opened : r.decision)?.slice(0, 80)}`
      }
      if (act === 'note') {
        const wrote = await D.noteLogins()
        return wrote.length === 0 ? 'nothing to write' : wrote.length === 1 && wrote[0]!.id.startsWith(`${x}.login`) ? 'written' : `written: ${wrote.map((e) => e.id).join(' ')}`
      }
      throw new Error(`${step}: not a step`)
    }

    const disk = pw.L.disk.read(), stands = pw.L.inner.stands()
    // the value the new device shows, as its own entry gives it: whose it is, is the attempt of the phone key the
    // device is bound to; and it is the value of that code and that key
    const value = await pw.L.taker.value(), held = disk.pending ?? disk.active
    const boundTo = held?.phone ?? disk.code?.bound, shownFor = held?.text ?? disk.code?.text
    const valueOf = value === null ? null : boundTo != null && shownFor !== undefined && value === await comparison(shownFor, boundTo) ? attemptOf(boundTo) ?? '?' : `${attemptOf(boundTo) ?? '?'}: ?`
    // what the new device asks the human, as its own entry gives it; and whose identity the package it holds is of
    const asks = await pw.L.taker.asks()
    if (asks !== null && (disk.pending === null || asks.value !== value)) pw.trouble.push('the new device asks with another value than it shows')
    // every message of the person the friend holds: the device it is from, where it carries that device's text
    const heard: string[] = []
    for (const msg of await B.h.inbox()) { const x = sentBy.get(msg.id); if (x !== undefined) heard.push(msg.text === `answer from ${x}` ? x : `${x}: "${msg.text}"`) }
    const delivered: string[] = []
    for (const [name, doc] of pw.docs) { const items = (await B.h.deliveryStatus(doc.digest)).items; if (items.some((i: any) => i.status === 'delivered')) delivered.push(items.length === 1 ? name : `${name}: ${items.length} records`) }
    const sessions: Partial<Record<Dev, string>> = {}
    for (const x of ['T', 'L'] as const) if (w.app.sessions.has(x)) sessions[x] = k(w.app.sessions.get(x)!)!
    const T = await seenPhone('T'), E = await seenPhone('E')
    // a sealed content the run sees for the first time is named by the phone that gave it and the attempt it says it is for
    for (const c of crossed.slice(mark)) if (c.k === 'send' && !packages.has(print(c.sealed))) { const base = `${c.x}.${codeOfId(c.sealed?.to)}`, n = [...packages.values()].filter((v) => v === base || v.startsWith(`${base} (`)).length; packages.set(print(c.sealed), n === 0 ? base : `${base} (package ${n + 1})`) }
    const contact = (await B.h.contacts()).filter((c: any) => c.id === pw.contactOfA)
    out.push({
      outcome: pw.trouble.length ? `${outcome}: ${pw.trouble.join('; ')}` : outcome,
      calls: crossed.slice(mark).map(said).filter((x): x is string => x !== null),
      after: {
        T: { runs: runs('T'), ...T, device: await seenDevice('T') }, E,
        L: {
          runs: runs('L'), code: stands.code === null ? null : codeOfId(stands.code), value: valueOf,
          asks: asks === null ? null : { as: asks.as, of: whose(disk.pending?.bundle.seed) }, active: disk.active === null ? null : whose(disk.active.bundle.seed), imports,
          device: device('L').from === null ? null : await seenDevice('L'),
        },
        // every package on its way, by the attempt it was handed on for and whose its content is
        wire: [...onWire].map(([place, sealed]) => found(place, packages.get(print(sealed)))).sort(),
        B: { delivered: delivered.sort(byName), heard: heard.sort() as Dev[], trusted: contact.length === 1 && contact[0].trust?.received === true },
        S: { accounts: [...w.app.accounts].map((d) => k(d)!).sort(), sessions },
      },
    })
  }
  await o.then?.(pw)
  return out
}
