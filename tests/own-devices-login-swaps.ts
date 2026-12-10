// What is handed over at a border is another attempt's, is handed over twice, or not at all: stand-ins for a
// device, a transport, a service or a run with that fault. Each names the step at which it first shows.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Case = { name: string, steps: string[], at: string, tamper: (w: any) => void }
const two = ['S.start:T.a1', 'S.start:T.a2', 'T.open:a1', 'T.open:a2']
const sent = (a: string): string[] => [`T.confirm:${a}`, `T.send:${a}`]
/** the phone logged in, shows two requests from before a key change, and holds the later head */
const OLDER = ['S.start:T.a1', 'T.open:a1', ...sent('a1'), 'S.start:T.a2', 'T.open:a2', 'S.start:T.a3', 'T.open:a3', 'S.rotate', 'S.start:T.a4', 'T.open:a4', ...sent('a4')]
/** wraps one method of the world's service */
const service = (w: any, name: string, f: (real: (...args: any[]) => Promise<any>, ...args: any[]) => Promise<any>): void => {
  const real = w.service
  w.service = { ...real, [name]: (...args: any[]) => f(real[name].bind(real), ...args) }
}
/** wraps one method of the phone's device */
const device = (w: any, name: string, f: (real: (...args: any[]) => any, ...args: any[]) => any): void => {
  const real = w.T.D[name].bind(w.T.D)
  w.T.D[name] = (...args: any[]) => f(real, ...args)
}

export const CASES: Case[] = [
  // ---- the start
  { name: 'the service hands out the first link again', steps: ['S.start:T.a1', 'S.start:T.a2', 'T.gone'], at: 'S.start:T.a2', tamper: (w) => { let first: any; service(w, 'start', async (real, ...args) => { const r = await real(...args); return (first ??= r) }) } },
  // ---- the open
  { name: 'the device opens the first link under the second name', steps: [...two, 'T.gone'], at: 'T.open:a2', tamper: (w) => { let first: string | undefined; device(w, 'openLogin', (real, link, as) => real(first ??= link, as)) } },
  { name: 'the device keeps the first request under the second name', steps: [...two, 'T.gone'], at: 'T.open:a2', tamper: (w) => device(w, 'openLogin', async (real, link, as) => { const r = await real(link, as); if (as === 'a2') w.T.D.shown.set('a2', w.T.D.shown.get('a1')); return r }) },
  { name: 'the device gives back the first request for the second', steps: [...two, 'T.gone'], at: 'T.open:a2', tamper: (w) => { let first: any; device(w, 'openLogin', async (real, link, as) => { const r = await real(link, as); first ??= r; return as === 'a2' ? first : r }) } },
  { name: 'the device swaps the places of two requests', steps: [...two, 'T.gone'], at: 'T.open:a2', tamper: (w) => device(w, 'openLogin', async (real, link, as) => { const r = await real(link, as), one = w.T.D.shown.get('a1'), other = w.T.D.shown.get('a2'); if (as === 'a2') { w.T.D.shown.set('a1', other); w.T.D.shown.set('a2', one) } return r }) },
  { name: 'the device opens a link twice', steps: [...two, 'T.gone'], at: 'T.open:a1', tamper: (w) => device(w, 'openLogin', async (real, link, as) => { await real(link, as); return real(link, as) }) },
  { name: 'two links from before a key change, each opened for the other', steps: ['S.start:T.a1', 'S.start:T.a2', 'S.rotate', 'T.open:a1', 'T.open:a2', 'T.gone'], at: 'T.open:a1', tamper: (w) => { const links: string[] = []; service(w, 'start', async (real, ...args) => { const r = await real(...args); links.push(r.link); return r }); device(w, 'openLogin', (real, link, as) => real(links[1 - links.indexOf(link)]!, as)) } },
  { name: 'a link from before a key change opened twice', steps: ['S.start:T.a1', 'S.rotate', 'T.open:a1', 'T.gone'], at: 'T.open:a1', tamper: (w) => device(w, 'openLogin', async (real, link, as) => { await real(link, as); return real(link, as) }) },
  { name: 'the service serves each request under the other id', steps: ['S.start:T.a1', 'S.start:T.a2', 'T.gone'], at: 'S.start:T.a2', tamper: (w) => { const ids: string[] = []; service(w, 'requestObject', (real, id) => { if (!ids.includes(id)) ids.push(id); return real(ids.length === 2 ? ids[1 - ids.indexOf(id)]! : id) }) } },
  // ---- the confirmation
  { name: 'two requests refused as older, each confirmed for the other', steps: [...OLDER, 'T.confirm:a2', 'T.confirm:a3', 'T.gone'], at: 'T.confirm:a2', tamper: (w) => device(w, 'confirmLogin', (real, as) => real(as === 'a2' ? 'a3' : as === 'a3' ? 'a2' : as)) },
  { name: 'a request refused as older confirmed twice', steps: [...OLDER, 'T.confirm:a2', 'T.gone'], at: 'T.confirm:a2', tamper: (w) => device(w, 'confirmLogin', async (real, as) => { if (as !== 'a2') return real(as); const kept = w.T.D.shown.get(as); await real(as); w.T.D.shown.set(as, kept); return real(as) }) },
  { name: 'a request refused as older without the holder being asked', steps: [...OLDER, 'T.confirm:a2', 'T.gone'], at: 'T.confirm:a2', tamper: (w) => device(w, 'confirmLogin', (real, as) => { if (as !== 'a2') return real(as); w.T.D.shown.delete(as); return Promise.resolve({ ok: false, code: 'service-newer' }) }) },
  { name: 'a word waited for under the first name, for the second request', steps: ['L.remove', 'S.start:L.a1', 'S.start:L.a2', 'L.open:a1', 'L.open:a2', 'L.confirm:a1', 'T.gone'], at: 'L.confirm:a1', tamper: (w) => { const real = w.L.D.confirmLogin.bind(w.L.D); w.L.D.confirmLogin = async (as: string) => { const r = await real(as === 'a1' ? 'a2' : as); return r } } },
  // ---- the answer
  { name: 'each place in the transport holds the other answer', steps: [...two, ...sent('a1'), ...sent('a2'), 'T.gone'], at: 'T.send:a2', tamper: (w) => { let kept: any = null, first: any; Object.defineProperty(w.T, 'post', { get: () => kept, set: (p: any) => { kept = p; if (p !== null && first !== undefined && first !== p) { const body = first.body; first.body = p.body; p.body = body } if (p !== null) first ??= p } }) } },
  { name: 'the service is handed the first answer for the second', steps: [...two, ...sent('a1'), ...sent('a2'), 'S.receive:T.a1', 'S.receive:T.a2', 'T.gone'], at: 'S.receive:T.a2', tamper: (w) => { let first: string | undefined; service(w, 'receiveForm', (real, body) => real(first ??= body)) } },
  { name: 'the service answers each answer with the other reply', steps: [...two, ...sent('a1'), 'S.receive:T.a1', ...sent('a2'), 'S.receive:T.a2', 'T.back:a1', 'T.back:a2', 'T.gone'], at: 'S.receive:T.a2', tamper: (w) => { let first: any; service(w, 'receiveForm', async (real, body) => { const r = await real(body), mine = { status: r.status, body: r.body }; if (first === undefined) { first = mine; return mine } const theirs = first.body; first.body = mine.body; mine.body = theirs; return mine }) } },
  // ---- the code
  { name: 'the service redeems the other attempt with its code and browser', steps: [...two, ...sent('a1'), 'S.receive:T.a1', 'T.back:a1', ...sent('a2'), 'S.receive:T.a2', 'T.back:a2', 'T.redeem:a1', 'T.gone'], at: 'T.redeem:a1', tamper: (w) => { const ids: string[] = []; service(w, 'start', async (real, ...args) => { const r = await real(...args); ids.push(r.attempt); return r }); service(w, 'redeem', (real) => real(ids[1], w.issued.get(ids[1]), { binding: 'browser of T, a2' })) } },
  // ---- the entries
  { name: 'an entry written with no log of the identifier', steps: ['S.start:T.a1', 'T.open:a1', 'T.confirm:a1', 'T.note', 'T.gone'], at: 'T.note', tamper: (w) => device(w, 'noteLogins', async (real) => { const out = await real(); for (const e of out) e.body.hint.log = []; return out }) },
  { name: 'an entry learned under another name', steps: ['S.start:T.a1', 'T.open:a1', 'T.confirm:a1', 'T.note', 'learn:T>L', 'T.gone'], at: 'learn:T>L', tamper: (w) => { const real = w.L.D.learn.bind(w.L.D); w.L.D.learn = (from: any) => { real(from); const e = w.L.D.entries.get('T.login'); w.L.D.entries.delete('T.login'); w.L.D.entries.set('L.login', e) } } },
  // ---- the key change
  { name: 'the service says it published a head its log does not hold', steps: ['S.rotate', 'T.gone'], at: 'S.rotate', tamper: (w) => service(w, 'rotateKey', async (real) => ({ ...(await real()), versions: 3 })) },
]
