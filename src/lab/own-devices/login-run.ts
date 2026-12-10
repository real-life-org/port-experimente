// The steps of login-rule.ts against the published library (0.42.0): two
// holders of one person over one seed and two stores, the library's own
// login service in the same process, and a small application behind it that
// keeps one account per identifier it was handed. After every step the run
// says what came of the step and reads what the rule's `seen` names: from
// the devices' stores, from the service, from the application; never from
// the rule. A step that fails in the library is not an error of the run:
// its outcome is compared like any other.
//
// Each device's store lets the run stand between a commit and what follows
// it, each device's transport holds the answer until the run delivers it,
// and the run holds the service's reply until the device takes it. So "the
// decision stands in the store", "the answer is on its way", "the service
// accepted it" and "the browser has its way back" are four moments of one
// confirmation. The clock moves in the step `time` and nowhere else.
import { createHolder, seedKeys } from 'rltp-own-devices'
import { InMemoryStore } from 'rltp-own-devices/testing'
import { create, toJsonl, vh, webvh } from 'rltp-own-devices/did-log'
import { REQUEST_MEDIA_TYPE, locate } from 'rltp-own-devices/login'
import { createLoginService, memoryLoginStock, type LoginService } from 'rltp-own-devices/login-service'
import { Device, type LoginSide } from './device'
import { heldFor, heldLogins } from './login-adopt'
import type { Person } from './fixture'
import { DEVS, LATE as LATE_S, run, type Dev, type Seen, type SeenDevice } from './login-rule'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const APP_LINK = 'https://wallet.example/login'
export const HOST = 'service.example'
const T0 = Date.parse('2026-12-10T09:00:00Z')
const LATE = LATE_S * 1000

/** A key of the service, from a number: the same number, the same key. */
async function serviceKey (label: string): Promise<{ publicKey: Uint8Array, sign: (bytes: Uint8Array) => Promise<Uint8Array> }> {
  const subtle = globalThis.crypto.subtle
  const seed = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(`own-devices login bench, service key ${label}`)))
  const pkcs8 = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20, ...seed])
  const priv = await subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign'])
  const x = ((await subtle.exportKey('jwk', priv)) as { x: string }).x
  return { publicKey: new Uint8Array(Buffer.from(x, 'base64url')), sign: async (bytes) => new Uint8Array(await subtle.sign({ name: 'Ed25519' }, priv, new Uint8Array(bytes))) }
}

/** A store that lets the run stand right after a commit landed: `hold()` arms it for the next commit and
 *  answers when that commit is in the store; the commit returns to its caller only once `release` is called. */
export class StandingStore {
  private armed: { landed: () => void, wait: Promise<void> } | null = null
  release: () => void = () => {}
  constructor (readonly inner: InMemoryStore) {}
  read (): Promise<any> { return this.inner.read() }
  async commit (version: string | null, next: any): Promise<any> {
    const r = await this.inner.commit(version, next)
    const armed = this.armed
    if (r.ok && armed !== null) { this.armed = null; armed.landed(); await armed.wait }
    return r
  }

  hold (): Promise<void> {
    return new Promise((landed) => { this.armed = { landed, wait: new Promise((release) => { this.release = release }) } })
  }

  /** No commit landed: the store stands for none. */
  unhold (): void { this.armed = null }
}

export type Post = { body: string, answer: (reply: any) => void }
export type Side = {
  D: Device, inner: InMemoryStore, store: StandingStore, post: Post | null, posted: () => void,
  /** what the holder was asked, at its own entry: every link it was given to open, with the request it handed
   *  out for it, and every request it was given to confirm */
  asked: { opened: Array<{ link: string, request: unknown }>, confirmed: unknown[] },
  /** every request the device fetched from the service, in their order: the id it asked for, and the `state` of
   *  the request it was given (null where it was given none) */
  fetched: Array<{ asked: string, got: unknown }>,
  /** the process ends: what the device showed is gone */
  end: () => void,
  /** the process runs (again): a new holder over the store, and the device from what it keeps */
  restart: () => Promise<void>,
}
export type World = {
  now: () => number, pass: (ms: number) => void, service: LoginService, did: string, T: Side, L: Side,
  /** a test sets it: the service cannot be reached */
  down: boolean,
  /** a test sets it: called before a device fetches anything from the service */
  onGet?: (url: string) => Promise<void>,
  /** the application: its accounts by identifier, the identifier it keeps a session of each browser for */
  app: { accounts: Set<string>, sessions: Map<Dev, string> },
  /** what the service wrote into its store when it accepted an answer, by the attempt's id: the identifier, and
   *  the code it made for the browser */
  admitted: Map<string, string>, issued: Map<string, string>,
  /** the head of the service a signed request verifies under: which of the service's keys signed it (null: none) */
  signedUnder: (jwt: string) => Promise<number | null>,
}

/** A with phone and laptop over one seed and two stores, and the service. `late`: how far the laptop's clock is ahead. */
export async function world (fill: number, late = LATE): Promise<World> {
  let now = T0
  const keys = { update: (n: number) => serviceKey(`update ${n}`), auth: (n: number) => serviceKey(`auth ${n}`) }
  const first = await create({ profile: webvh(HOST), updateKey: await keys.update(0), next: [(await keys.update(1)).publicKey], authKey: (await keys.auth(0)).publicKey, time: new Date(T0 - 3_600_000).toISOString().replace('.000Z', 'Z') })
  const did = (first[0] as any).state.id as string
  const stock = memoryLoginStock()
  // the service's store, watched: after each of its transactions the rows it named are read, and an attempt
  // that carries an accepted identifier is noted
  const rows = stock.connect(), admitted = new Map<string, string>(), issued = new Map<string, string>()
  const watched = {
    ...rows,
    async transact (keys: any, change: any): Promise<any> {
      const r = await rows.transact(keys, change)
      for (const key of keys) {
        const row = (await rows.read(key)) as any
        if (typeof row?.id !== 'string' || typeof row.admitted?.did !== 'string') continue
        admitted.set(row.id, row.admitted.did)
        // (the row loses the code when it is handed out: the first one seen is kept)
        if (typeof row.admitted.code === 'string' && !issued.has(row.id)) issued.set(row.id, row.admitted.code)
      }
      return r
    },
  }
  let drawn = 0
  const service = createLoginService({
    did, keys, now: () => now, store: watched as any, profile: vh, appLink: APP_LINK, name: 'Example service',
    random: (bytes) => new Uint8Array(bytes).fill(0).map((_, i) => (i === 0 ? ++drawn : 7)),
  })
  await service.open({ log: toJsonl(first) })
  const where = locate(did) as { origin: string, logUrl: string }
  const seed = new Uint8Array(64).fill(fill)

  async function side (name: Dev, ahead: number): Promise<Side> {
    const inner = new InMemoryStore()
    const clock = (): number => now + ahead
    const S = { inner, post: null, posted: () => {}, fetched: [], asked: { opened: [], confirmed: [] } } as unknown as Side
    const transport = {
      async get (url: string): Promise<any> {
        if (W.down) return { error: 'unreachable' }
        await W.onGet?.(url)
        if (url === where.logUrl) return { status: 200, type: 'text/jsonl', text: await service.didLog() }
        const asked = url.startsWith(`${where.origin}/login/request/`) ? url.slice(url.lastIndexOf('/') + 1) : null
        // (through the world's service, as the run asks it: one way to the service for both)
        const jwt = asked !== null ? await W.service.requestObject(asked) : null
        if (asked !== null) S.fetched.push({ asked, got: jwt === null ? null : stateOf(jwt) })
        return jwt === null ? { status: 404, type: '', text: '' } : { status: 200, type: REQUEST_MEDIA_TYPE, text: jwt }
      },
      // the answer is held: the run delivers it to the service as a step of its own
      post: (_url: string, body: string): Promise<any> => new Promise((answer) => { S.post = { body, answer }; S.posted() }),
    }
    const provider = seedKeys(seed)
    const P = { store: inner, seed, fill, late: ahead, read: async () => ((await inner.read()) as any).state } as unknown as Person
    const logins: LoginSide = { store: inner, keys: provider as any, transport, now: clock, appLink: APP_LINK }
    S.end = () => { S.D = S.D.again(S.D.P) }
    S.restart = async () => {
      S.store = new StandingStore(inner)
      const h = await createHolder({ store: S.store, keys: provider } as any, { modules: [], invariants: true, login: { transport, now: clock, appLink: APP_LINK } } as any) as any
      // the holder's own entry for logins, watched: what it was given and what it handed out
      const login = {
        ...h.login,
        open: async (link: string) => { const r = await h.login.open(link); S.asked.opened.push({ link, request: r.ok ? r.request : undefined }); return r },
        confirm: (request: unknown, give?: unknown) => { S.asked.confirmed.push(request); return h.login.confirm(request, give) },
      }
      const Q = { ...P, h: Object.create(h, { login: { value: login } }) }
      S.D = S.D === undefined ? new Device(name, Q, logins) : S.D.again(Q)
    }
    await S.restart()
    return S
  }
  const W = {
    now: () => now, pass: (ms: number) => { now += ms }, service, did, down: false,
    app: { accounts: new Set(), sessions: new Map() }, admitted, issued,
    async signedUnder (jwt: string) {
      const [h, p, sig] = jwt.split('.')
      for (let n = 0; n < 4; n++) {
        const key = await globalThis.crypto.subtle.importKey('raw', (await keys.auth(n)).publicKey as BufferSource, { name: 'Ed25519' }, false, ['verify'])
        if (await globalThis.crypto.subtle.verify({ name: 'Ed25519' }, key, Buffer.from(sig ?? '', 'base64url'), new TextEncoder().encode(`${h}.${p}`))) return n + 1
      }
      return null
    },
  } as unknown as World
  W.T = await side('T', 0); W.L = await side('L', late)
  return W
}

/** One whole login of the browser on X, from the start to the application's answer (for the tests beside the
 *  traces). `binding`: what the service ties the attempt to. `redeem: false`: the browser does not come back; the
 *  attempt and its code are returned. */
export async function logIn (w: World, x: Dev, o: { binding?: string, redeem?: boolean } = {}): Promise<{ opened: any, decision: any, handed: any, attempt: string, code: string | null }> {
  const S = w[x], binding = o.binding ?? `browser of ${x}`
  const st = await w.service.start('same-device', { binding })
  if (st.kind !== 'started') throw new Error(`start: ${st.kind}`)
  const none = { handed: null, attempt: st.attempt, code: null }
  const opened = await S.D.openLogin(st.link)
  if (!opened.ok) return { opened, decision: null, ...none }
  const posted = new Promise<void>((ok) => { S.posted = ok })
  const p = S.D.confirmLogin()
  if ((await Promise.race([posted.then(() => 'posted'), p])) !== 'posted') return { opened, decision: await p, ...none }
  const post = S.post!
  S.post = null
  const reply = await w.service.receiveForm(post.body)
  post.answer({ status: reply.status, type: 'application/json', text: reply.body })
  const decision = await p
  const back = decision?.sent?.reply?.returnTo
  const code = typeof back === 'string' ? new URL(back).searchParams.get('response_code') : null
  const handed = code !== null && o.redeem !== false ? await w.service.redeem(st.attempt, code, { binding }) : null
  if (handed?.kind === 'login') { w.app.accounts.add(handed.did); w.app.sessions.set(x, handed.did) }
  return { opened, decision, handed, attempt: st.attempt, code }
}

/** the `state` a signed request carries (its payload is read; its signature is the device's to check) */
const stateOf = (jwt: string): unknown => { try { return JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()).state } catch { return undefined } }

/** The head of the service a device holds, as it is seen: the number of entries, where the entry the device
 *  holds at that height is the one the service's log has there; else that number with what is wrong. A number
 *  alone would let a head of the right height and another branch pass. */
export function headSeen (raw: unknown, serviceDid: string, serviceLog: string | null): number | string | null {
  const held = heldLogins(raw).find((h) => h.service === serviceDid)?.head
  if (held === undefined) return null
  const lines = (serviceLog ?? '').split('\n').filter((line) => line.trim() !== '')
  let there: unknown
  try { there = JSON.parse(lines[held.versions - 1] ?? 'null')?.versionId } catch { there = undefined }
  return there === held.versionId ? held.versions : `${held.versions}: not the entry the service has there`
}

type Try = {
  x: Dev, a: string, id: string, link: string, requestId: string, state: string, binding: string,
  /** what came of opening this attempt's link: what the device asked the service for and was given, and the
   *  request the holder handed out */
  fetched: { asked: string, got: unknown } | null, request: unknown,
  /** the device's confirmation, the answer the transport holds, the service's reply the run holds, the way back */
  pending: Promise<any> | null, post: Post | null, received: boolean, reply: { status: number, body: string } | null, back: string | null, redeemed: boolean,
}
export type Step = { outcome: string, after: Seen }

/** Runs the steps and returns, for each, what came of it and what is seen after it. A run the rule does not
 *  take (a step after the phone is gone, an answer sent with no decision) is refused here, before anything is
 *  done; the rule is asked for nothing else. `tick`: the seconds in a `time`. `before`, `then`: called with
 *  the world before the first step and after the last. */
export async function runAgainstLibrary (steps: string[], o: { same?: boolean, fill?: number, tick?: number, before?: (w: World) => void, then?: (w: World) => Promise<void> } = {}): Promise<Step[]> {
  run(steps, o.same === true, o.tick)
  const w = await world(o.fill ?? 0x61, o.same ? 0 : LATE)
  const tick = (o.tick ?? 61) * 1000
  o.before?.(w)
  const tries = new Map<string, Try>()
  const names: string[] = []
  const k = (did: string | null): string | null => {
    if (did === null) return null
    if (!names.includes(did)) names.push(did)
    return `k${names.indexOf(did) + 1}`
  }
  const out: Step[] = []
  let gone = false
  // The one rule of what is seen of an attempt: two things are kept, the attempt that was addressed (the place:
  // the name a request is shown under, the id the service was asked for, the attempt an answer was sent or a
  // reply taken for) and the attempt the thing found there belongs to, read from the thing itself. `a2` says
  // that both are a2; `a2: a1` that a1's lies where a2's was asked for; `a2: ?` that it is nobody's.
  const at = (place: string, is: string | undefined): string => (is === place ? place : `${place}: ${is ?? '?'}`)
  const find = (f: (t: Try) => boolean): Try | undefined => [...tries.values()].find(f)
  const whose = {
    /** a request the device shows: the attempt whose link gave the holder this very request, where the device
     *  asked for that attempt's id and was given that attempt's request */
    shown: (x: Dev, request: unknown): string | undefined => find((u) => u.x === x && u.request === request && u.fetched?.asked === u.requestId && u.fetched.got === u.state)?.a,
    /** a request the service serves: the attempt it names */
    served: (jwt: string): string | undefined => { const u = find((v) => v.state === stateOf(jwt)); return u && `${u.x}.${u.a}` },
    /** an answer: the attempt it names */
    answer: (body: string): string | undefined => { const u = find((v) => v.state === new URLSearchParams(body).get('state')); return u && `${u.x}.${u.a}` },
    /** a code: the attempt the service made it for */
    code: (x: Dev, back: string): string | undefined => { const code = new URL(back).searchParams.get('response_code'); return find((u) => u.x === x && code !== null && w.issued.get(u.id) === code)?.a },
  }
  const of = (x: Dev, f: (t: Try) => boolean, name: (t: Try) => string): string[] => [...tries.values()].filter((t) => t.x === x && f(t)).map(name).sort()

  // a phone that is gone shows nothing; what it held is still read from its store
  const seenDevice = async (x: Dev): Promise<SeenDevice> => {
    const S = w[x], there = !(x === 'T' && gone)
    return {
      holds: k(heldFor((await S.inner.read()).state, w.did)),
      head: headSeen((await S.inner.read()).state, w.did, await w.service.didLog()),
          shown: there ? [...S.D.shown].map(([place, v]) => at(place, whose.shown(x, v.request))).sort() : [],
      codes: there ? of(x, (t) => t.back !== null && !t.redeemed, (t) => at(t.a, whose.code(x, t.back!))) : [],
      entries: [...S.D.entries.values()].map((e) => e.id).sort(),
      open: [...S.D.entries.values()].filter((e) => !S.D.applied.has(e.id)).map((e) => e.id).sort(),
      other: k(S.D.other),
    }
  }

  for (const step of steps) {
    let outcome = ''
    if (step === 'time') w.pass(tick)
    else if (step === 'S.rotate') { const r = await w.service.rotateKey(); if (r.kind !== 'published') outcome = r.kind }
    else if (step === 'T.gone') gone = true   // the phone takes no step any more, and the run asks it nothing
    else if (step.startsWith('learn:')) w[step[8] as Dev].D.learn(w[step[6] as Dev].D)
    else if (step.startsWith('S.start:')) {
      const x = step[8] as Dev, a = step.slice(10), binding = `browser of ${x}, ${a}`
      const st = await w.service.start('same-device', { binding })
      outcome = st.kind
      if (st.kind === 'started') tries.set(`${x}.${a}`, { x, a, id: st.attempt, link: st.link, requestId: st.requestUri.slice(st.requestUri.lastIndexOf('/') + 1), state: st.state, binding, fetched: null, request: undefined, pending: null, post: null, received: false, reply: null, back: null, redeemed: false })
    } else if (step.startsWith('S.receive:')) {
      const t = tries.get(step.slice(10))!
      const reply = await w.service.receiveForm(t.post!.body)
      t.received = true
      outcome = reply.status === 200 ? 'accepted' : /not open/.test(reply.body) ? 'refused' : `refused: ${reply.body}`
      // the reply is on its way back; a device that does not wait for it any more never takes it
      if (t.pending !== null) t.reply = reply
    } else {
      const x = step[0] as Dev, S = w[x], D = S.D
      const [act, arg] = step.slice(2).split(':') as [string, string]
      const t = tries.get(`${x}.${arg}`)!
      if (act === 'open') {
        const before = S.fetched.length, calls = S.asked.opened.length
        const opened = await D.openLogin(t.link, arg)
        t.fetched = S.fetched.length === before + 1 ? S.fetched[before]! : null
        t.request = opened.ok ? opened.request : undefined
        outcome = opened.ok ? 'shown' : opened.reason
        // whatever came of it: the holder was given this attempt's link, and the service was asked for this
        // attempt's request and gave it
        const link = S.asked.opened[calls]?.link
        if (link !== t.link) outcome += `: the holder was given the link of ${find((u) => u.link === link)?.a ?? '?'}`
        if (t.fetched !== null && t.fetched.asked !== t.requestId) outcome += `: the service was asked for the request of ${find((u) => u.requestId === t.fetched!.asked)?.a ?? '?'}`
        if (t.fetched !== null && t.fetched.got !== null && t.fetched.got !== t.state) outcome += `: the service gave the request of ${find((u) => u.state === t.fetched!.got)?.a ?? '?'}`
      } else if (act === 'confirm') {
        const landed = S.store.hold(), calls = S.asked.confirmed.length
        const p = D.confirmLogin(arg)
        const first = await Promise.race([landed.then(() => 'landed'), p])
        if (first === 'landed') { t.pending = p; outcome = 'decided' } else { S.store.unhold(); outcome = first?.ok === false ? first.code : `decided with no commit: ${JSON.stringify(first)}` }
        // whatever came of it: where the holder was asked, it was given the request it handed out for this attempt's link
        if (S.asked.confirmed.length > calls) {
          const from = S.asked.opened.find((o) => o.request !== undefined && o.request === S.asked.confirmed[calls])?.link
          if (from !== t.link) outcome += `: the holder was given the request of ${find((u) => u.link === from)?.a ?? '?'}`
        }
      } else if (act === 'note' || act === 'note*') {
        const written = await D.noteLogins()
        outcome = written.length === 1 && written[0]!.id === `${x}.login` && written[0]!.writer === x ? 'written' : `written: ${written.map((e) => e.id).join(' ')}`
        // a head of the service that is not the service's: a formally plausible versionId, and one entry more
        if (act === 'note*') { const h = (written[0]!.body as any).hint.head; h.versions += 1; h.versionId = `${h.versions}-QmWrongHeadWrongHeadWrongHeadWrongHeadWrongHead` }
      } else if (act === 'send') {
        const posted = new Promise<void>((ok) => { S.posted = ok })
        S.store.release()
        const first = await Promise.race([posted.then(() => 'posted'), t.pending])
        if (first === 'posted') { t.post = S.post; S.post = null; outcome = 'sent' } else { t.pending = null; outcome = first?.ok === true ? first.sent.state : `not sent: ${JSON.stringify(first)}` }
      } else if (act === 'back') {
        t.post!.answer({ status: t.reply!.status, type: 'application/json', text: t.reply!.body })
        const d = await t.pending
        t.pending = null; t.reply = null
        const back = d?.sent?.reply?.returnTo
        if (typeof back === 'string') { t.back = back; outcome = 'code' } else outcome = 'nothing'
      } else if (act === 'redeem') {
        const r = await w.service.redeem(t.id, new URL(t.back!).searchParams.get('response_code'), { binding: t.binding })
        t.redeemed = true
        // the application: one account per identifier it was handed, and a session for this browser
        if (r.kind === 'login') { w.app.accounts.add(r.did); w.app.sessions.set(x, r.did) }
        outcome = r.kind === 'login' ? 'session' : r.kind === 'gone' ? 'nothing' : r.kind
      } else if (act === 'stop') {
        // the process ends: a commit never returns to it, nothing more is posted, no reply is taken
        for (const u of tries.values()) if (u.x === x) { u.pending = null; u.reply = null }
        S.end()
      } else if (act === 'restart') {
        await S.restart()
      } else if (act === 'apply') {
        const r = await D.step(w.now())
        outcome = r.entry !== arg ? `the device applies ${r.entry}` : r.waits !== undefined ? `waits: ${r.waits}` : D.judged.get(arg)!.kind
      } else if (step === 'L.remove') {
        D.remove('T')
      } else if (step === 'L.recover') D.recovered = true
      else throw new Error(`${step}: not a step`)
    }
    // the phone is gone: nobody waits for a reply there
    if (gone) for (const u of tries.values()) if (u.x === 'T') { u.pending = null; u.reply = null }
    const open: string[] = []
    // every request the service serves: whose it is, and which of the service's keys signed it
    const signed: Record<string, number | null> = {}
    for (const [name, t] of tries) {
      const jwt = await w.service.requestObject(t.requestId)
      if (jwt !== null) { open.push(at(name, whose.served(jwt))); signed[name] = await w.signedUnder(jwt) }
    }
    // (a service with no log has no head: 0)
    const head = ((await w.service.didLog()) ?? '').split('\n').filter((line) => line.trim() !== '').length
    const T = await seenDevice('T'), L = await seenDevice('L')
    const sessions: Partial<Record<Dev, string>> = {}, browsers: Partial<Record<Dev, string | null>> = {}
    for (const x of DEVS) {
      if (w.app.sessions.has(x)) sessions[x] = k(w.app.sessions.get(x)!)!
      if (!(x === 'T' && gone)) browsers[x] = sessions[x] ?? null
    }
    // what the service accepted, per attempt: read after every step from what it wrote into its store for that
    // attempt, not from what was sent to it
    const accepted: Record<string, string> = {}
    for (const [name, t] of tries) if (w.admitted.has(t.id)) accepted[name] = k(w.admitted.get(t.id)!)!
    out.push({
      outcome,
      after: {
        T, L, wire: [...tries].filter(([, t]) => t.post !== null && !t.received).map(([name, t]) => at(name, whose.answer(t.post!.body))).sort(),
        service: { head, open: open.sort(), signed: signed as Record<string, number>, accepted }, browsers,
        app: { accounts: [...w.app.accounts].map((d) => k(d)!).sort(), sessions },
        hint: w.L.D.hint,
      },
    })
  }
  await o.then?.(w)
  return out
}
