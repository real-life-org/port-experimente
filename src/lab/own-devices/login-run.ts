// The steps of login-rule.ts against the published library (0.42.0): two
// holders of one person over one seed and two stores, the library's own
// login service in the same process, and a small application behind it that
// keeps one account per identifier it was handed. After every step the run
// reads what the rule's `seen` names: from the devices' stores, from the
// service's store, from the application; never from the rule.
//
// Each device's store lets the run stand between a commit and what follows
// it, and each device's transport holds the answer until the run delivers
// it. So "the decision stands in the store", "the answer is on its way" and
// "the service accepted it" are three moments of one confirmation.
import { createHolder, seedKeys } from 'rltp-own-devices'
import { InMemoryStore } from 'rltp-own-devices/testing'
import { create, toJsonl, vh, webvh } from 'rltp-own-devices/did-log'
import { CLIENT_ID_PREFIX, REQUEST_MEDIA_TYPE, locate } from 'rltp-own-devices/login'
import { createLoginService, createVerifier, memoryLoginStock, type LoginService } from 'rltp-own-devices/login-service'
import { Device, type LoginSide } from './device'
import { heldFor } from './login-adopt'
import type { Person } from './fixture'
import { CODE, LATE as LATE_S, STEP as STEP_S, run, type Dev, type Seen, type SeenDevice } from './login-rule'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const APP_LINK = 'https://wallet.example/login'
export const HOST = 'service.example'
const T0 = Date.parse('2026-12-10T09:00:00Z')
/** the rule's times, in milliseconds */
const STEP = STEP_S * 1000, LATE = LATE_S * 1000, CODE_LIFE = (CODE + 1) * 1000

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
}

export type Side = { D: Device, inner: InMemoryStore, store: StandingStore, post: { body: string, answer: (reply: any) => void } | null, posted: () => void, restart: () => Promise<void> }
export type World = {
  now: () => number, pass: (ms: number) => void, service: LoginService, did: string, T: Side, L: Side,
  /** a test sets it: the service cannot be reached */
  down: boolean,
  /** the application: its accounts by identifier, the identifier each browser has a session for */
  app: { accounts: Set<string>, sessions: Map<Dev, string> },
  /** the identifiers the service holds a log for, of those named */
  accepted: (dids: string[]) => Promise<string[]>,
}

/** A with phone and laptop over one seed and two stores, and the service. `late`: how far the laptop's clock is ahead. */
export async function world (fill: number, late = LATE): Promise<World> {
  let now = T0
  const keys = { update: (n: number) => serviceKey(`update ${n}`), auth: (n: number) => serviceKey(`auth ${n}`) }
  const first = await create({ profile: webvh(HOST), updateKey: await keys.update(0), next: [(await keys.update(1)).publicKey], authKey: (await keys.auth(0)).publicKey, time: new Date(T0 - 3_600_000).toISOString().replace('.000Z', 'Z') })
  const did = (first[0] as any).state.id as string
  const stock = memoryLoginStock()
  let drawn = 0
  const service = createLoginService({
    did, keys, now: () => now, store: stock.connect(), profile: vh, appLink: APP_LINK, name: 'Example service',
    random: (bytes) => new Uint8Array(bytes).fill(0).map((_, i) => (i === 0 ? ++drawn : 7)),
  })
  await service.open({ log: toJsonl(first) })
  const verifier = createVerifier({ profile: vh, audience: CLIENT_ID_PREFIX + did, now: () => now, store: stock.connect() })
  const where = locate(did) as { origin: string, logUrl: string }
  const seed = new Uint8Array(64).fill(fill)

  async function side (name: Dev, ahead: number): Promise<Side> {
    const inner = new InMemoryStore()
    const clock = (): number => now + ahead
    const S = { inner, post: null, posted: () => {} } as unknown as Side
    const transport = {
      async get (url: string): Promise<any> {
        if (W.down) return { error: 'unreachable' }
        if (url === where.logUrl) return { status: 200, type: 'text/jsonl', text: await service.didLog() }
        const jwt = url.startsWith(`${where.origin}/login/request/`) ? await service.requestObject(url.slice(url.lastIndexOf('/') + 1)) : null
        return jwt === null ? { status: 404, type: '', text: '' } : { status: 200, type: REQUEST_MEDIA_TYPE, text: jwt }
      },
      // the answer is held: the run delivers it to the service as a step of its own
      post: (_url: string, body: string): Promise<any> => new Promise((answer) => { S.post = { body, answer }; S.posted() }),
    }
    const provider = seedKeys(seed)
    const P = { store: inner, seed, fill, late: ahead, read: async () => ((await inner.read()) as any).state } as unknown as Person
    const logins: LoginSide = { store: inner, keys: provider as any, transport, now: clock, appLink: APP_LINK }
    // the process runs (again): a new holder over the store, and the device from what it keeps
    S.restart = async () => {
      S.store = new StandingStore(inner)
      const Q = { ...P, h: await createHolder({ store: S.store, keys: provider } as any, { modules: [], invariants: true, login: { transport, now: clock, appLink: APP_LINK } } as any) }
      S.D = S.D === undefined ? new Device(name, Q, logins) : S.D.again(Q)
    }
    await S.restart()
    return S
  }
  const W = {
    now: () => now, pass: (ms: number) => { now += ms }, service, did, down: false,
    app: { accounts: new Set(), sessions: new Map() },
    accepted: async (dids: string[]) => { const out: string[] = []; for (const d of dids) if ((await verifier.holding(d)) !== undefined) out.push(d); return out },
  } as unknown as World
  W.T = await side('T', 0); W.L = await side('L', late)
  return W
}

/** One whole login of the browser on X, from the start to the application's answer (for the tests beside the traces). */
export async function logIn (w: World, x: Dev): Promise<{ opened: any, decision: any, handed: any }> {
  const S = w[x], binding = `browser of ${x}`
  const st = await w.service.start('same-device', { binding })
  if (st.kind !== 'started') throw new Error(`start: ${st.kind}`)
  const opened = await S.D.openLogin(st.link)
  if (!opened.ok) return { opened, decision: null, handed: null }
  const posted = new Promise<void>((ok) => { S.posted = ok })
  const p = S.D.confirmLogin()
  if ((await Promise.race([posted.then(() => 'posted'), p])) !== 'posted') return { opened, decision: await p, handed: null }
  const post = S.post!
  S.post = null
  const reply = await w.service.receiveForm(post.body)
  post.answer({ status: reply.status, type: 'application/json', text: reply.body })
  const decision = await p
  const back = decision?.sent?.reply?.returnTo
  const handed = typeof back === 'string' ? await w.service.redeem(st.attempt, new URL(back).searchParams.get('response_code'), { binding }) : null
  if (handed?.kind === 'login') { w.app.accounts.add(handed.did); w.app.sessions.set(x, handed.did) }
  return { opened, decision, handed }
}

/** Runs the steps and returns what is seen after each. A run the rule does not take (a step after the phone is
 *  gone, a removal before, an answer sent with no decision) is refused here, before anything is done; the rule is
 *  asked for nothing else. Throws also where the library cannot take a step the rule takes. */
export async function runAgainstLibrary (steps: string[], o: { same?: boolean, fill?: number } = {}): Promise<Seen[]> {
  run(steps, o.same === true)
  const w = await world(o.fill ?? 0x61, o.same ? 0 : LATE)
  const attempts: Array<{ attempt: string, requestId: string }> = []
  const cur: Partial<Record<Dev, { attempt: string, link: string }>> = {}
  const pending: Partial<Record<Dev, Promise<any>>> = {}
  const back: Partial<Record<Dev, string | null>> = {}
  const names: string[] = []
  const k = (did: string | null): string | null => {
    if (did === null) return null
    if (!names.includes(did)) names.push(did)
    return `k${names.indexOf(did) + 1}`
  }
  const out: Seen[] = []
  let gone = false

  const seenDevice = async (S: Side): Promise<SeenDevice> => ({
    holds: k(heldFor((await S.inner.read()).state, w.did)),
    asked: S.D.asked !== null,
    entries: [...S.D.entries.keys()].sort(),
    open: S.D.open(),
    other: k(S.D.other),
  })

  for (const step of steps) {
    if (!o.same) w.pass(STEP)
    if (step === 'code.expires') w.pass(CODE_LIFE)
    else if (step === 'T.gone') gone = true   // the phone takes no step any more, and the run asks it nothing
    else if (step.startsWith('learn:')) w[step[8] as Dev].D.learn(w[step[6] as Dev].D)
    else if (step.startsWith('S.start:')) {
      const x = step[8] as Dev
      const st = await w.service.start('same-device', { binding: `browser of ${x}` })
      if (st.kind !== 'started') throw new Error(`${step}: ${st.kind}`)
      attempts.push({ attempt: st.attempt, requestId: st.requestUri.slice(st.requestUri.lastIndexOf('/') + 1) })
      cur[x] = { attempt: st.attempt, link: st.link }
    } else if (step.startsWith('S.receive:')) {
      const x = step[10] as Dev, S = w[x]
      const post = S.post!
      S.post = null
      const reply = await w.service.receiveForm(post.body)
      if (reply.status !== 200) throw new Error(`${step}: the service answers ${reply.status} ${reply.body}`)
      post.answer({ status: reply.status, type: 'application/json', text: reply.body })
      // what the device makes of the reply is the device's: a phone that is gone is not asked
      if (!(x === 'T' && gone)) {
        const d = await pending[x]
        back[x] = d?.sent?.reply?.returnTo ?? null
        if (back[x] === null) throw new Error(`${step}: the device got no way back: ${JSON.stringify(d)}`)
      }
    } else {
      const x = step[0] as Dev, S = w[x], D = S.D
      const [act, arg] = step.slice(2).split(':')
      if (act === 'open') {
        const opened = await D.openLogin(cur[x]!.link)
        if (!opened.ok) throw new Error(`${step}: ${opened.reason} ${opened.detail ?? ''}`)
      } else if (act === 'confirm') {
        const landed = S.store.hold()
        const p = D.confirmLogin()
        pending[x] = p
        const first = await Promise.race([landed.then(() => 'landed'), p])
        if (first !== 'landed') throw new Error(`${step}: ${JSON.stringify(first)}`)
      } else if (act === 'note' || act === 'note*') {
        const written = await D.noteLogins()
        if (written.length !== 1) throw new Error(`${step}: ${written.length} entries written`)
        // a head of the service that is not the service's: a formally plausible versionId, and one entry more
        if (act === 'note*') { const h = (written[0]!.body as any).hint.head; h.versions += 1; h.versionId = `${h.versions}-QmWrongHeadWrongHeadWrongHeadWrongHeadWrongHead` }
      } else if (act === 'send') {
        const posted = new Promise<void>((ok) => { S.posted = ok })
        S.store.release()
        await posted
      } else if (act === 'redeem') {
        const code = new URL(back[x]!).searchParams.get('response_code')
        const r = await w.service.redeem(cur[x]!.attempt, code, { binding: `browser of ${x}` })
        // the application: one account per identifier it was handed, and a session for this browser
        if (r.kind === 'login') { w.app.accounts.add(r.did); w.app.sessions.set(x, r.did) } else if (r.kind !== 'gone') throw new Error(`${step}: ${r.kind}`)
        delete cur[x]
      } else if (act === 'stop') {
        // the process ends: the commit never returns to it, nothing is posted, the holder is not used again
        delete pending[x]; delete cur[x]
      } else if (act === 'restart') {
        await S.restart()
        await S.D.noteLogins()
      } else if (act === 'apply') {
        const r = await D.step(w.now())
        if (r.entry !== arg) throw new Error(`${step}: the device applies ${r.entry}`)
        if (r.waits !== undefined) throw new Error(`${step}: waits (${r.waits})`)
      } else if (step === 'L.remove') {
        D.remove('T')
      } else if (step === 'L.recover') D.recovered = true
      else throw new Error(`${step}: not a step`)
    }
    const T = await seenDevice(w.T), L = await seenDevice(w.L)
    let open = 0
    for (const a of attempts) if ((await w.service.requestObject(a.requestId)) !== null) open++
    const sessions: Partial<Record<Dev, string>> = {}
    for (const x of ['T', 'L'] as const) if (w.app.sessions.has(x)) sessions[x] = k(w.app.sessions.get(x)!)!
    out.push({
      T, L, wire: (['L', 'T'] as const).filter((x) => w[x].post !== null),
      service: { open, accepted: (await w.accepted(names)).map((d) => k(d)!).sort() },
      app: { accounts: [...w.app.accounts].map((d) => k(d)!).sort(), sessions },
      hint: w.L.D.hint,
    })
  }
  return out
}
