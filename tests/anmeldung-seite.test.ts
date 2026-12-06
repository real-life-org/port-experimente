import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PAGE, pageOf } from '../src/lab/anmeldung/page'

// The script of the demo's page (src/lab/anmeldung/page.ts), run as it is against a document of stubs, a
// `fetch` whose answers the test holds and releases, and the test's clock. What a person could lose by an
// unlucky order is asked here: a tap sent twice, a new code that cannot be had, an answer that comes late.

const scriptOf = (html: string): string => html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'))
const SCRIPT = scriptOf(PAGE)
/** the page of a login someone else asked for (the bridge) */
const ASKED = scriptOf(pageOf({ name: 'Anmeldestelle', tag: 'Anmeldung', asked: true }))

interface Call { method: string, path: string, body: string, answer: (status: number, json: unknown) => void, fail: () => void }
function page (o: { mobile?: boolean, search?: string, script?: string } = {}) {
  const elements = new Map<string, Record<string, unknown>>()
  const el = (id: string) => {
    let e = elements.get(id)
    if (!e) elements.set(id, (e = { hidden: id !== 'laden', textContent: '', innerHTML: '', title: '', style: {}, onclick: null, replaceChildren: () => undefined, append: () => undefined }))
    return e
  }
  const calls: Call[] = []
  /** the addresses the page put in place of its own */
  const replaced: string[] = []
  const location = { search: o.search ?? '', href: 'https://dienst.example/' }
  const fetchStub = (path: string, init: { method?: string, body?: string, signal?: AbortSignal } = {}) => new Promise((resolve, reject) => {
    // a call is settled once: answered, failed, or given up by the page; it stays in `calls` for the record
    const call: Call & { done?: boolean } = {
      method: init.method ?? 'GET', path, body: init.body ?? '',
      answer: (status, json) => { call.done = true; resolve({ ok: status >= 200 && status < 300, status, json: async () => json }) },
      fail: () => { call.done = true; reject(new TypeError('network')) },
    }
    init.signal?.addEventListener('abort', () => { call.done = true; reject(new DOMException('timeout', 'AbortError')) })
    calls.push(call)
  })
  new Function('document', 'matchMedia', 'fetch', 'location', 'history', o.script ?? SCRIPT)(
    { getElementById: el, createElement: () => ({ style: {}, className: '', textContent: '' }) },
    () => ({ matches: o.mobile === true }), fetchStub, location, { replaceState: (_s: unknown, _t: unknown, to: string) => { replaced.push(to) } },
  )
  const shown = () => ['laden', 'qrbox', 'hierbox', 'drin', 'fehlerbox'].filter((id) => el(id).hidden === false)
  const tap = (id: string) => (el(id).onclick as () => unknown)()
  /** the calls not yet answered, by path */
  const open = (path: string) => calls.filter((c) => c.path.startsWith(path) && !(c as { done?: boolean }).done)
  const take = (path: string): Call => {
    const c = open(path)[0]
    if (!c) throw new Error(`no open call to ${path}; calls: ${calls.map((x) => x.path).join(', ')}`)
    ;(c as { done?: boolean }).done = true
    return c
  }
  const turns = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
  return { el, calls, location, shown, tap, open, take, turns, replaced }
}
// `expiresAt` is the service's time and may be far from the browser's: the page counts from `lifeMs`
const started = (vorgang: string, at: number) => ({ vorgang, link: `https://web-of-trust.de/a#${vorgang}`, qrSvg: `<svg id="${vorgang}"/>`, expiresAt: at + 86_400_000, lifeMs: 300_000 })
const T0 = Date.parse('2026-12-05T10:00:00Z')

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T0) })
afterEach(() => { vi.useRealTimers() })

/** a desktop page up to its first QR code */
async function atQr () {
  const p = page()
  p.take('/status').answer(200, {})
  await p.turns()
  p.take('/start').answer(200, started('A', T0))
  await p.turns()
  expect(p.shown()).toEqual(['qrbox'])
  expect(p.el('qr').innerHTML).toBe('<svg id="A"/>')
  return p
}

test('a confirmed login is collected although the next code cannot be had', async () => {
  const p = await atQr()
  // the code is renewed shortly before its window ends, and that start fails
  await vi.advanceTimersByTimeAsync(295_000)
  for (const c of p.open('/status')) { (c as { done?: boolean }).done = true; c.answer(200, { pending: true }) }
  await p.turns()
  p.take('/start').fail()
  await p.turns()
  // the page keeps the code it has and keeps asking for the attempt behind it
  expect(p.shown()).toEqual(['qrbox'])
  expect(p.el('hinweis').textContent).toContain('konnte nicht erneuert werden')
  await vi.advanceTimersByTimeAsync(1500)
  const ask = p.take('/status?vorgang=A')
  ask.answer(200, { user: 'did:vh:x', name: 'Ada' })
  await p.turns()
  expect(p.shown()).toEqual(['drin'])
  expect(p.el('name').textContent).toBe('Ada')
  // nothing gave attempt A up before its login was collected
  expect(p.calls.filter((c) => c.path === '/abbrechen' && c.body.includes('A'))).toEqual([])
})

test('a failed renewal is tried again, and with nothing left to wait for the page says so', async () => {
  const p = await atQr()
  await vi.advanceTimersByTimeAsync(295_000)
  for (const c of p.open('/status')) { (c as { done?: boolean }).done = true; c.answer(200, { pending: true }) }
  p.take('/start').answer(503, { error: 'busy' })
  await p.turns()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(p.open('/start')).toHaveLength(1)
  // the attempt behind the code is gone meanwhile, and the next start fails too
  for (const c of p.open('/status')) { (c as { done?: boolean }).done = true; c.answer(200, { again: true }) }
  await p.turns()
  p.take('/start').answer(503, { error: 'busy' })
  await p.turns()
  expect(p.shown()).toEqual(['fehlerbox'])
  expect(p.el('fehler').textContent).toBe('Gerade sind zu viele Anmeldungen offen. Versuche es gleich noch einmal.')
})

test('one start at a time, whoever asks for it: the timer and the poll together begin one attempt', async () => {
  const p = await atQr()
  await vi.advanceTimersByTimeAsync(295_000)
  expect(p.open('/start')).toHaveLength(1)
  // while that start is under way the attempt behind the code ends, and the poll wants a new code too
  for (const c of p.open('/status')) { (c as { done?: boolean }).done = true; c.answer(200, { again: true }) }
  await p.turns()
  await vi.advanceTimersByTimeAsync(3000)
  for (const c of p.open('/status')) { (c as { done?: boolean }).done = true; c.answer(200, { again: true }) }
  await p.turns()
  expect(p.calls.filter((c) => c.path === '/start')).toHaveLength(2)
  p.take('/start').answer(200, started('B', Date.now()))
  await p.turns()
  expect(p.el('qr').innerHTML).toBe('<svg id="B"/>')
})

test('a tap sent twice begins one attempt: on the same device, and for a code', async () => {
  const p = page({ mobile: true })
  p.take('/status').answer(200, {})
  await p.turns()
  expect(p.shown()).toEqual(['hierbox'])
  p.tap('hier'); p.tap('hier')
  await p.turns()
  expect(p.calls.filter((c) => c.path === '/start')).toHaveLength(1)
  p.take('/start').answer(200, started('S', T0))
  await p.turns()
  expect(p.location.href).toBe('https://web-of-trust.de/a#S')
  // the other device asked for while the start for this one runs: still one start at a time, and when it
  // has ended the page does what was asked last (it shows a code and does not leave for the app)
  const o = page({ mobile: true })
  o.take('/status').answer(200, {})
  await o.turns()
  o.tap('hier'); o.tap('zuQr')
  await o.turns()
  expect(o.calls.filter((c) => c.path === '/start')).toHaveLength(1)
  o.take('/start').answer(200, { link: 'https://web-of-trust.de/a#G', expiresAt: T0, lifeMs: 300_000 })
  await o.turns()
  expect(o.location.href).toBe('https://dienst.example/')
  expect(new URLSearchParams(o.take('/start').body).get('geraet')).toBe('anderes')
  // and the same where the start for this device fails
  const f = page({ mobile: true })
  f.take('/status').answer(200, {})
  await f.turns()
  f.tap('hier'); f.tap('zuQr')
  await f.turns()
  f.take('/start').fail()
  await f.turns()
  f.take('/start').answer(200, started('Q', T0))
  await f.turns()
  expect(f.shown()).toEqual(['qrbox'])
  // on a computer: two taps on the way to the code
  const d = await atQr()
  d.tap('zuHier')
  d.tap('zuQr'); d.tap('zuQr')
  await d.turns()
  expect(d.open('/start')).toHaveLength(1)
})

test('an answer that comes back after the page moved on changes nothing', async () => {
  const p = await atQr()
  await vi.advanceTimersByTimeAsync(1500)
  const late = p.take('/status?vorgang=A')
  p.tap('zuHier')
  expect(p.shown()).toEqual(['hierbox'])
  late.answer(200, { pending: true })
  await p.turns()
  await vi.advanceTimersByTimeAsync(5000)
  // no new code, no return to the QR page
  expect(p.shown()).toEqual(['hierbox'])
  expect(p.open('/start')).toEqual([])
  // a start that was under way when the page moved on is given up once it answers
  const q = await atQr()
  await vi.advanceTimersByTimeAsync(295_000)
  for (const c of q.open('/status')) { (c as { done?: boolean }).done = true; c.answer(200, { pending: true }) }
  const renewal = q.take('/start')
  q.tap('zuHier')
  renewal.answer(200, started('B', Date.now()))
  await q.turns()
  expect(q.shown()).toEqual(['hierbox'])
  expect(q.calls.filter((c) => c.path === '/abbrechen').map((c) => c.body).sort()).toEqual(['vorgang=A', 'vorgang=B'])
})

test('a status answer that never comes does not stop the asking', async () => {
  const p = await atQr()
  await vi.advanceTimersByTimeAsync(1500)
  expect(p.open('/status?vorgang=A')).toHaveLength(1)   // asked, and no answer comes
  await vi.advanceTimersByTimeAsync(3000)
  expect(p.open('/status?vorgang=A')).toHaveLength(1)   // one at a time
  await vi.advanceTimersByTimeAsync(5000)               // given up after five seconds, then asked again
  const asked = p.calls.filter((c) => c.path === '/status?vorgang=A')
  expect(asked.length).toBeGreaterThan(1)
  asked.at(-1)!.answer(200, { user: 'did:vh:x', name: 'Ada' })
  await p.turns()
  expect(p.shown()).toEqual(['drin'])
})

test('a start that does not answer is given up: the buttons work again, and nothing empty counts as an attempt', async () => {
  const p = page({ mobile: true })
  p.take('/status').answer(200, {})
  await p.turns()
  p.tap('hier')
  await p.turns()
  expect(p.open('/start')).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(10_000)             // no answer within ten seconds
  await p.turns()
  expect(p.shown()).toEqual(['fehlerbox'])
  expect(p.location.href).toBe('https://dienst.example/')
  // trying again begins with the session there may be, then offers the login
  p.tap('nochmal')
  await p.turns()
  p.take('/status').answer(200, {})
  await p.turns()
  expect(p.shown()).toEqual(['hierbox'])
  p.tap('hier')
  await p.turns()
  // an answer without a link is no attempt
  p.take('/start').answer(200, {})
  await p.turns()
  expect(p.shown()).toEqual(['fehlerbox'])
  expect(p.location.href).toBe('https://dienst.example/')
})

test('the first status that does not answer: the page says so and tries again from the beginning, with the session where there is one', async () => {
  const p = page()
  expect(p.shown()).toEqual(['laden'])
  await vi.advanceTimersByTimeAsync(10_000)
  await p.turns()
  expect(p.shown()).toEqual(['fehlerbox'])
  p.tap('nochmal')
  await p.turns()
  p.take('/status').answer(200, { user: 'did:vh:x', name: 'Ada' })
  await p.turns()
  expect(p.shown()).toEqual(['drin'])
  expect(p.calls.filter((c) => c.path === '/start')).toEqual([])
})

test('signed out is said on the service’s word only', async () => {
  const p = page()
  p.take('/status').answer(200, { user: 'did:vh:x', name: 'Ada' })
  await p.turns()
  expect(p.shown()).toEqual(['drin'])
  for (const answer of [(c: Call) => c.answer(403, {}), (c: Call) => c.fail()]) {
    p.tap('ab')
    await p.turns()
    answer(p.take('/abmelden'))
    await p.turns()
    expect([p.shown(), p.el('abfehler').hidden, p.el('abgemeldet').hidden]).toEqual([['drin'], false, true])
  }
  p.tap('ab')
  await p.turns()
  p.take('/abmelden').answer(200, {})
  await p.turns()
  expect(p.el('abgemeldet').hidden).toBe(false)
  expect(p.open('/start')).toHaveLength(1)
})

test('the way back that made no session: the page says how to go on', async () => {
  const p = page({ mobile: true, search: '?zurueck=offen' })
  expect(p.el('zurueck').hidden).toBe(false)
  expect(page({ mobile: true }).el('zurueck').hidden).toBe(true)
  // the note leaves the address; a login someone else asked for keeps its name there, for a reload
  expect(p.replaced).toEqual(['/'])
  expect(page({ script: ASKED, mobile: true, search: '?t=TX9&zurueck=offen' }).replaced).toEqual(['/?t=TX9'])
})

test('a login someone else asked for: the starts name it, a login leads on where the service says, and only the service’s word ends it', async () => {
  const p = page({ script: ASKED, search: '?t=TX1' })
  expect(p.el('abbruch').hidden).toBe(false)
  p.take('/status').answer(200, {})
  await p.turns()
  const start = p.take('/start')
  expect(Object.fromEntries(new URLSearchParams(start.body))).toEqual({ geraet: 'anderes', t: 'TX1' })
  start.answer(200, started('A', T0))
  await p.turns()
  await vi.advanceTimersByTimeAsync(1500)
  // the poll names the login it belongs to, so that the service can lead the browser on again if the
  // answer that does it gets lost: that one is lost here, and the next one arrives
  const lost = p.take('/status?vorgang=A')
  expect(lost.path).toBe('/status?vorgang=A&t=TX1')
  lost.fail()
  await p.turns()
  await vi.advanceTimersByTimeAsync(1500)
  p.take('/status?vorgang=A&t=TX1').answer(200, { weiter: 'https://sso.example/cb?code=c&state=s' })
  await p.turns()
  expect(p.location.href).toBe('https://sso.example/cb?code=c&state=s')

  // the login ended otherwise: the page says so, and begins nothing new by itself
  const q = page({ script: ASKED, search: '?t=TX2' })
  q.take('/status').answer(200, {})
  await q.turns()
  q.take('/start').answer(200, started('B', T0))
  await q.turns()
  await vi.advanceTimersByTimeAsync(1500)
  q.take('/status?vorgang=B').answer(200, { over: true })
  await q.turns()
  expect([q.shown(), q.el('fehler').textContent]).toEqual([['fehlerbox'], 'Diese Anmeldung ist beendet. Beginne sie dort neu, von wo du gekommen bist.'])
  expect(q.open('/start')).toEqual([])

  // giving it up: the service's answer leads back; no answer is no answer, and the page does not call the login over
  const c = page({ script: ASKED, search: '?t=TX3', mobile: true })
  c.take('/status').answer(200, {})
  await c.turns()
  c.tap('abbruch')
  await c.turns()
  const cancel = c.take('/abbrechen-anmeldung')
  expect(cancel.body).toBe('t=TX3')
  cancel.fail()
  await c.turns()
  expect(c.el('fehler').textContent).toBe('Gerade nicht möglich.')
  c.tap('abbruch')
  await c.turns()
  c.take('/abbrechen-anmeldung').answer(409, { error: 'over' })
  await c.turns()
  expect(c.el('fehler').textContent).toBe('Diese Anmeldung ist beendet. Beginne sie dort neu, von wo du gekommen bist.')
  c.tap('abbruch')
  await c.turns()
  c.take('/abbrechen-anmeldung').answer(200, { weiter: 'https://sso.example/cb?error=access_denied&state=s' })
  await c.turns()
  expect(c.location.href).toBe('https://sso.example/cb?error=access_denied&state=s')
})

test('the demo’s page takes no notice of a t in its address', async () => {
  const p = page({ search: '?t=TX1' })
  expect(p.el('abbruch').hidden).not.toBe(false)
  p.take('/status').answer(200, {})
  await p.turns()
  expect(p.take('/start').body).toBe('geraet=anderes')
})

test('a login someone else asked for: trying again while a start is still under way comes to a code once that start ended', async () => {
  const p = page({ script: ASKED, search: '?t=TX4' })
  p.take('/status').answer(200, {})
  await p.turns()
  // the first start does not answer yet; the person gives the login up, and that fails
  const slow = p.take('/start')
  p.tap('abbruch')
  await p.turns()
  p.take('/abbrechen-anmeldung').fail()
  await p.turns()
  expect(p.el('fehler').textContent).toBe('Gerade nicht möglich.')
  // trying again: the page asks from the beginning, and the code it wants waits for the start under way
  p.tap('nochmal')
  await p.turns()
  p.take('/status').answer(200, {})
  await p.turns()
  expect([p.shown(), p.open('/start')]).toEqual([['laden'], []])
  slow.answer(200, started('A', T0))
  await p.turns()
  // the attempt nobody waits for is given up, and the one the page waits for is begun and collected
  expect(p.take('/abbrechen').body).toBe('vorgang=A')
  p.take('/start').answer(200, started('B', T0))
  await p.turns()
  expect([p.shown(), p.el('qr').innerHTML]).toEqual([['qrbox'], '<svg id="B"/>'])
  await vi.advanceTimersByTimeAsync(1500)
  expect(p.take('/status?vorgang=').path).toBe('/status?vorgang=B&t=TX4')
  expect(p.open('/status?vorgang=A')).toEqual([])

  // the same where the start under way fails: the page still comes to its code
  const q = page({ script: ASKED, search: '?t=TX5' })
  q.take('/status').answer(200, {})
  await q.turns()
  const lost = q.take('/start')
  q.tap('abbruch')
  await q.turns()
  q.take('/abbrechen-anmeldung').fail()
  await q.turns()
  q.tap('nochmal')
  await q.turns()
  q.take('/status').answer(200, {})
  await q.turns()
  lost.fail()
  await q.turns()
  q.take('/start').answer(200, started('C', T0))
  await q.turns()
  expect(q.shown()).toEqual(['qrbox'])
  // a wish for a code that the page moved on from is no wish any more
  const r = page({ script: ASKED, search: '?t=TX6' })
  r.take('/status').answer(200, {})
  await r.turns()
  const first = r.take('/start')
  r.tap('zuQr')                       // asked for while the start runs
  r.tap('zuHier')                     // and moved on from
  first.answer(200, started('D', T0))
  await r.turns()
  expect([r.shown(), r.open('/start')]).toEqual([['hierbox'], []])
})

test('a login someone else asked for: the service’s word that it is over stands when giving it up fails afterwards', async () => {
  const p = page({ script: ASKED, search: '?t=TX7' })
  p.take('/status').answer(200, {})
  await p.turns()
  p.take('/start').answer(200, started('A', T0))
  await p.turns()
  await vi.advanceTimersByTimeAsync(1500)
  const poll = p.take('/status?vorgang=A')
  p.tap('abbruch')
  await p.turns()
  // the poll under way says that the login ended; then giving it up gets no answer
  poll.answer(200, { over: true })
  await p.turns()
  const over = 'Diese Anmeldung ist beendet. Beginne sie dort neu, von wo du gekommen bist.'
  expect(p.el('fehler').textContent).toBe(over)
  p.take('/abbrechen-anmeldung').fail()
  await p.turns()
  expect([p.shown(), p.el('fehler').textContent]).toEqual([['fehlerbox'], over])
  // the same where a start was told so
  const q = page({ script: ASKED, search: '?t=TX8' })
  q.take('/status').answer(200, {})
  await q.turns()
  q.take('/start').answer(409, { error: 'over' })
  await q.turns()
  expect(q.el('fehler').textContent).toBe(over)
  q.tap('abbruch')
  await q.turns()
  q.take('/abbrechen-anmeldung').fail()
  await q.turns()
  expect(q.el('fehler').textContent).toBe(over)
  // an answer that leads on is still followed
  p.tap('abbruch')
  await p.turns()
  p.take('/abbrechen-anmeldung').answer(200, { weiter: 'https://sso.example/cb?error=access_denied' })
  await p.turns()
  expect(p.location.href).toBe('https://sso.example/cb?error=access_denied')
})

test('a login someone else asked for: the page asks by its name whenever it has no attempt to wait for, and is led on where the code is there already', async () => {
  // at its beginning (loaded again, or back from the app)
  const a = page({ script: ASKED, search: '?t=TX10&zurueck=offen', mobile: true })
  const first = a.take('/status')
  expect(first.path).toBe('/status?t=TX10')
  first.answer(200, { weiter: 'https://sso.example/cb?code=c' })
  await a.turns()
  expect(a.location.href).toBe('https://sso.example/cb?code=c')
  // an attempt that is gone without a word (the service could not say whether the code was written):
  // before a new code the page asks by the name, and is led on
  const p = page({ script: ASKED, search: '?t=TX11' })
  p.take('/status').answer(200, {})
  await p.turns()
  p.take('/start').answer(200, started('A', T0))
  await p.turns()
  await vi.advanceTimersByTimeAsync(1500)
  p.take('/status?vorgang=A').answer(200, {})
  await p.turns()
  expect(p.open('/start')).toEqual([])
  const named = p.take('/status?t=TX11')
  named.answer(200, { weiter: 'https://sso.example/cb?code=d' })
  await p.turns()
  expect([p.location.href, p.open('/start')]).toEqual(['https://sso.example/cb?code=d', []])
  // and where there is no code, the new one comes; an answer that does not come holds nothing up for good
  for (const how of ['none', 'fails'] as const) {
    const q = page({ script: ASKED, search: '?t=TX12' })
    q.take('/status').answer(200, {})
    await q.turns()
    q.take('/start').answer(200, started('B', T0))
    await q.turns()
    await vi.advanceTimersByTimeAsync(1500)
    q.take('/status?vorgang=B').answer(200, { again: true })
    await q.turns()
    const ask = q.take('/status?t=TX12')
    if (how === 'none') ask.answer(200, {}); else ask.fail()
    await q.turns()
    q.take('/start').answer(200, started('C', T0))
    await q.turns()
    expect([q.shown(), q.el('qr').innerHTML], how).toEqual([['qrbox'], '<svg id="C"/>'])
  }
  // the demo's page has no such name and asks nothing more
  const d = await atQr()
  await vi.advanceTimersByTimeAsync(1500)
  d.take('/status?vorgang=').answer(200, { again: true })
  await d.turns()
  expect(d.calls.filter((c) => c.path.startsWith('/status?t='))).toEqual([])
})
