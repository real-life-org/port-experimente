// What the one who runs the carrier can tell of a person with several
// devices and several relations (log-many/OPERATOR.md).
//
// A model, not the mediator: persons, each with devices and relations; for
// every relation an address at the carrier where the friend deposits and the
// person's devices fetch; between each two devices of a person a line in
// each direction, on which a device passes on what it took. The carrier
// notes every request: when, deposit or fetch, at which address, how many
// bytes, and where the request came from as far as it can see. Nothing else.
//
// Then the operator reads its notes three ways (by a field, by time, by
// size) and says which addresses it holds to be one person's. The bench
// compares that with what is so.

/** one request, as the carrier notes it */
export interface Seen {
  at: number
  what: 'deposit' | 'fetch'
  address: string
  /** bytes that went in (deposit) or came back (fetch; 0 where nothing waited) */
  size: number
  /** where the request came from, as far as the carrier sees */
  origin: string
  /** anything a request carries in the clear beside its address */
  tag?: string
}

export interface Ways {
  /** when a device fetches: all its addresses in one go when it wakes, or each address at a time of its own */
  fetch: 'all in one go' | 'each address at its own time'
  /** what the carrier sees of where a device's requests come from: the same for all of them, or nothing that two
   *  requests for different addresses have in common (how a device gets there is not modelled) */
  origin: 'one per device' | 'none in common'
  /** how a device passes on to the person's other devices what it took: at once and as large as it is; or one
   *  document of one size on every line in every period, at a time of its own, filled or empty. The two in
   *  between take the plain way apart: at once, but every document of one size (time alone); as large as it is, but
   *  at a time of its own within the next hour (size alone). */
  forward: 'at once, as large as it is' | 'one of one size per period' | 'at once, one size' | 'later, as large as it is'
  /** the counter-check: every fetch carries an identifier of the device in the clear */
  wrong?: 'a shared identifier'
}

export const PERIOD = 3600
export const ONE_SIZE = 4096
const WRAP = 150

/** a small generator with a seed, so that a run can be made again */
export function rng (seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export interface World {
  ways: Ways
  seen: Seen[]
  /** what is so, and the carrier is not told: the person of every address, and which addresses are relations */
  person: Record<string, number>
  relation: Record<string, true>
  persons: Array<{ devices: number, relations: string[], lines: Record<string, string> }>
  periods: number
  /** for the way of one size: bytes taken and not passed on when the run ends, and the longest a document waited
   *  on a device before it was passed on (or, not passed on, until the run ended), in hours begun */
  left: number
  late: number
}

/** Runs `periods` periods of `persons` persons, each with `devices` devices and `relations` relations. In a period
 *  a friend writes on a relation with the chance `busy`; every device fetches every address of the person once. The
 *  device whose fetch comes first after a deposit takes the document and passes it on to the others. `perPeriod`:
 *  how many documents of one size a device deposits on each of its lines in a period (the way of one size). */
export function run (seed: number, ways: Ways, o: { persons: number, devices: number | ((person: number) => number), relations: number, periods: number, busy?: number, perPeriod?: number }): World {
  const r = rng(seed)
  const name = (): string => Array.from({ length: 4 }, () => Math.floor(r() * 0x100000000).toString(16).padStart(8, '0')).join('')
  const w: World = { ways, seen: [], person: Object.create(null), relation: Object.create(null), persons: [], periods: o.periods, left: 0, late: 0 }
  for (let p = 0; p < o.persons; p++) {
    const devices = typeof o.devices === 'number' ? o.devices : o.devices(p)
    const relations = Array.from({ length: o.relations }, name)
    const lines: Record<string, string> = Object.create(null)
    for (let a = 0; a < devices; a++) for (let b = 0; b < devices; b++) if (a !== b) lines[`${a}>${b}`] = name()
    for (const x of [...relations, ...Object.values(lines)]) w.person[x] = p
    for (const x of relations) w.relation[x] = true
    w.persons.push({ devices, relations, lines })
  }
  /** what a device has taken and not passed on yet, by line: size and the time it was taken at */
  const toPass = new Map<string, Array<{ size: number, at: number }>>()
  const originOf = new Map<string, string>()
  const origin = (p: number, d: number, address: string): string => {
    const key = ways.origin === 'one per device' ? `${p}|${d}` : `${p}|${d}|${address}`
    if (!originOf.has(key)) originOf.set(key, name())
    return originOf.get(key) as string
  }
  // One line of time for the whole run: what is planned ahead (a friend writes, a device fetches, a device deposits
  // its document of one size) and what follows from a fetch (a device passes on). Each happens at its time; what was
  // deposited waits at the carrier until a fetch takes it, across the ends of periods and of the run.
  interface Event { at: number, run: () => void }
  const planned: Event[] = []
  const follows: Event[] = []
  const later = (e: Event): void => { let i = follows.length; while (i > 0 && (follows[i - 1] as Event).at > e.at) i--; follows.splice(i, 0, e) }
  const waiting = new Map<string, number[]>()
  const deposit = (at: number, address: string, size: number, from: string): void => {
    w.seen.push({ at, what: 'deposit', address, size, origin: from })
    waiting.set(address, [...(waiting.get(address) ?? []), size])
  }
  const waited = (at: number, x: { at: number }): void => { w.late = Math.max(w.late, Math.ceil((at - x.at) / PERIOD)) }
  for (let period = 0; period < o.periods; period++) {
    const t0 = period * PERIOD
    w.persons.forEach((person, p) => {
      for (const address of person.relations) {
        if (r() >= (o.busy ?? 0.3)) continue
        const at = t0 + r() * PERIOD, size = 200 + Math.floor(r() * 1800)
        // (the friend's side is not looked at here: every deposit of a friend comes from somewhere of its own)
        planned.push({ at, run: () => deposit(at, address, size, name()) })
      }
      for (let d = 0; d < person.devices; d++) {
        const mine = [...person.relations, ...Object.entries(person.lines).filter(([k]) => k.endsWith('>' + d)).map(([, a]) => a)]
        const wake = t0 + r() * PERIOD
        mine.forEach((address, i) => {
          const at = ways.fetch === 'all in one go' ? wake + i * 0.05 : t0 + r() * PERIOD
          planned.push({ at, run: () => {
            const got = waiting.get(address) ?? []
            waiting.delete(address)
            w.seen.push({ at, what: 'fetch', address, size: got.reduce((n, x) => n + x, 0), origin: origin(p, d, address), ...(ways.wrong === 'a shared identifier' ? { tag: `device ${p}.${d}` } : {}) })
            if (w.relation[address] !== true) return
            for (const size of got) for (let other = 0; other < person.devices; other++) {
              if (other === d) continue
              const line = person.lines[`${d}>${other}`] as string
              if (ways.forward === 'one of one size per period') { toPass.set(line, [...(toPass.get(line) ?? []), { size, at }]); continue }
              const then = ways.forward === 'later, as large as it is' ? at + r() * PERIOD : at + 0.2
              const sent = ways.forward === 'at once, one size' ? ONE_SIZE : size + WRAP
              later({ at: then, run: () => deposit(then, line, sent, origin(p, d, line)) })
            }
          } })
        })
        if (ways.forward === 'one of one size per period') {
          for (let other = 0; other < person.devices; other++) {
            if (other === d) continue
            const line = person.lines[`${d}>${other}`] as string
            for (let k = 0; k < (o.perPeriod ?? 1); k++) {
              const at = t0 + r() * PERIOD
              // (filled with what is there to pass on, in the order it was taken, as far as it fits, or empty: the
              // carrier sees the same either way. What does not fit waits on the device.)
              planned.push({ at, run: () => {
                const queue = toPass.get(line) ?? []
                let room = ONE_SIZE - WRAP
                while (queue.length > 0 && (queue[0] as { size: number }).size <= room) { const x = queue.shift() as { size: number, at: number }; room -= x.size; waited(at, x) }
                deposit(at, line, ONE_SIZE, origin(p, d, line))
              } })
            }
          }
        }
      }
    })
  }
  planned.sort((a, b) => a.at - b.at)
  for (let i = 0; i < planned.length || follows.length > 0;) {
    const next = planned[i]
    if (follows.length > 0 && (next === undefined || (follows[0] as Event).at <= next.at)) (follows.shift() as Event).run()
    else { (next as Event).run(); i++ }
  }
  const end = o.periods * PERIOD
  for (const queue of toPass.values()) for (const x of queue) { w.left += x.size; waited(end, x) }
  w.seen.sort((a, b) => a.at - b.at)
  return w
}

// ── the operator reads its notes ──────────────────────────────────────────

/** groups of addresses, from pairs held to belong together */
function groups (addresses: string[], pairs: Array<[string, string]>): string[][] {
  const up = new Map(addresses.map((a) => [a, a]))
  const top = (a: string): string => { let x = a; while (up.get(x) !== x) x = up.get(x) as string; up.set(a, x); return x }
  for (const [a, b] of pairs) up.set(top(a), top(b))
  const out = new Map<string, string[]>()
  for (const a of addresses) out.set(top(a), [...(out.get(top(a)) ?? []), a])
  return [...out.values()]
}
const addressesOf = (seen: Seen[]): string[] => [...new Set(seen.map((s) => s.address))].sort()

/** By a field: addresses whose fetches share an origin, or anything carried in the clear. */
export function byField (seen: Seen[]): string[][] {
  const first = new Map<string, string>()
  const pairs: Array<[string, string]> = []
  for (const s of seen) {
    if (s.what !== 'fetch') continue
    for (const v of [`origin ${s.origin}`, ...(s.tag === undefined ? [] : [`tag ${s.tag}`])]) {
      const known = first.get(v)
      if (known === undefined) first.set(v, s.address); else if (known !== s.address) pairs.push([known, s.address])
    }
  }
  return groups(addressesOf(seen), pairs)
}

/** By time: two addresses that are asked for within `window` seconds of each other in at least `share` of the
 *  periods. */
export function byTime (seen: Seen[], periods: number, window = 2, share = 0.5): string[][] {
  const count = new Map<string, Set<number>>()
  const fetches = seen.filter((s) => s.what === 'fetch')
  for (let i = 0; i < fetches.length; i++) {
    const a = fetches[i] as Seen
    for (let j = i + 1; j < fetches.length && (fetches[j] as Seen).at - a.at <= window; j++) {
      const b = fetches[j] as Seen
      if (a.address === b.address) continue
      const key = a.address < b.address ? `${a.address} ${b.address}` : `${b.address} ${a.address}`
      if (!count.has(key)) count.set(key, new Set())
      ;(count.get(key) as Set<number>).add(Math.floor(a.at / PERIOD))
    }
  }
  const pairs = [...count].filter(([, in_]) => in_.size >= share * periods).map(([k]) => k.split(' ') as [string, string])
  return groups(addressesOf(seen), pairs)
}

/** By size: a fetch that brought bytes at one address, and within `window` seconds a deposit at another address
 *  that is as large as one of the documents that waited there plus a fixed wrap; seen at least `times`. (The
 *  operator knows the sizes of what waited: it kept the documents.) `anySize`: the reading by what follows, which
 *  does not look at the size of the deposit at all. */
export function bySize (seen: Seen[], window = 5, times = 2, anySize = false): string[][] {
  const waited = new Map<string, number[]>()
  const count = new Map<string, number>()
  for (let i = 0; i < seen.length; i++) {
    const s = seen[i] as Seen
    if (s.what === 'deposit') { waited.set(s.address, [...(waited.get(s.address) ?? []), s.size]); continue }
    const sizes = waited.get(s.address) ?? []
    waited.delete(s.address)
    if (sizes.length === 0) continue
    for (let j = i + 1; j < seen.length && (seen[j] as Seen).at - s.at <= window; j++) {
      const d = seen[j] as Seen
      if (d.what !== 'deposit' || d.address === s.address || (!anySize && !sizes.includes(d.size - WRAP))) continue
      const key = `${s.address} ${d.address}`
      count.set(key, (count.get(key) ?? 0) + 1)
    }
  }
  return groups(addressesOf(seen), [...count].filter(([, n]) => n >= times).map(([k]) => k.split(' ') as [string, string]))
}
/** By what follows: a fetch that brought bytes, and within `window` seconds a deposit at another address, of any
 *  size; seen at least `times` (three: with two, a few pairs that are not one person's come in by chance). */
export const byWhatFollows = (seen: Seen[], window = 1, times = 3): string[][] => bySize(seen, window, times, true)

/** How many devices fetch at an address, as the operator counts them: fetches per period, rounded. */
export function devicesCounted (seen: Seen[], periods: number): Record<string, number> {
  const n: Record<string, number> = Object.create(null)
  for (const s of seen) if (s.what === 'fetch') n[s.address] = (n[s.address] ?? 0) + 1
  for (const a of Object.keys(n)) n[a] = Math.round((n[a] as number) / periods)
  return n
}

/** What the operator's groups are worth, over the pairs of relations: how many pairs it holds to be one person's
 *  (`held`), how many of those are (`right`), and how many pairs of relations of one person there are (`are`). */
export function worth (w: World, held: string[][]): { held: number, right: number, are: number } {
  let pairs = 0, right = 0
  for (const g of held) {
    const rel = g.filter((a) => w.relation[a] === true)
    for (let i = 0; i < rel.length; i++) for (let j = i + 1; j < rel.length; j++) { pairs++; if (w.person[rel[i] as string] === w.person[rel[j] as string]) right++ }
  }
  const are = w.persons.reduce((n, p) => n + p.relations.length * (p.relations.length - 1) / 2, 0)
  return { held: pairs, right, are }
}

/** What a way costs, per device and day: fetches, how many origins they come from as the carrier sees it (one
 *  where a device fetches all in one go from one place; one per fetch where nothing is in common), and the
 *  documents and bytes it deposits for its other devices. */
export function cost (w: World): { fetches: number, origins: number, passedOn: number, bytes: number } {
  const devices = w.persons.reduce((n, p) => n + p.devices, 0)
  const lines = new Set(w.persons.flatMap((p) => Object.values(p.lines)))
  const days = w.periods * PERIOD / 86400
  const passed = w.seen.filter((s) => s.what === 'deposit' && lines.has(s.address))
  const per = (n: number): number => Math.round(n / devices / days)
  const fetches = w.seen.filter((s) => s.what === 'fetch')
  const goes = w.ways.origin === 'one per device' && w.ways.fetch === 'all in one go' ? new Set(fetches.map((s) => `${s.origin} ${Math.floor(s.at / PERIOD)}`)).size : fetches.length
  return { fetches: per(fetches.length), origins: per(goes), passedOn: per(passed.length), bytes: per(passed.reduce((n, s) => n + s.size, 0)) }
}

/** The notes as a whole hold together: every fetch brought exactly what was deposited at its address since the
 *  fetch before it, no more and no less. Returns the fetches for which that is not so. */
export function astray (seen: Seen[]): Seen[] {
  const since = new Map<string, number>()
  const out: Seen[] = []
  for (const s of seen) {
    if (s.what === 'deposit') { since.set(s.address, (since.get(s.address) ?? 0) + s.size); continue }
    if (s.size !== (since.get(s.address) ?? 0)) out.push(s)
    since.delete(s.address)
  }
  return out
}
