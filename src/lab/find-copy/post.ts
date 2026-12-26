// The mailbox service as the bench needs it: it keeps a document until the address fetches it, for a week at most,
// and takes only so many waiting documents of one sender for one address. An address is a public key; who has the
// key fetches. Everything that reaches it is written down, as a curious operator would. Contract and results: FIND.md.
import type { Key } from '../blind-holder/holder'

/** hours */
export const DAY = 24
/** how long a document waits */
export const KEEP = 7 * DAY
/** waiting documents of one sender for one address (the setting of the mediator that runs today) */
export const WAITING = 100

export type Sent = 'stored' | 'refused-full'
export interface Doc { readonly from: string; readonly body: string }
interface Waiting extends Doc { readonly at: number }

export interface Saw {
  readonly op: 'send' | 'fetch'
  /** the address written to or fetched */
  readonly address: string
  /** send: the address of the sender */
  readonly from?: string
  /** send: the length of the document; its content is sealed in the field and is not looked at here */
  readonly size?: number
  /** network level, a named limit and no value of the protocol: the connection it came on, and when */
  readonly line: string
  readonly at: number
}

export class Post {
  now = 0
  readonly seen: Saw[] = []
  readonly #boxes = new Map<string, Waiting[]>()

  #waiting (address: string): Waiting[] {
    const kept = (this.#boxes.get(address) ?? []).filter(d => this.now - d.at < KEEP)
    this.#boxes.set(address, kept)
    return kept
  }

  send (by: Key, to: string, body: string, line: string): Sent {
    this.seen.push({ op: 'send', address: to, from: by.pub, size: body.length, line, at: this.now })
    const box = this.#waiting(to)
    if (box.filter(d => d.from === by.pub).length >= WAITING) return 'refused-full'
    box.push({ from: by.pub, body, at: this.now })
    return 'stored'
  }

  /** What waits, in order. Fetched is gone: the service keeps nothing that was handed over. */
  fetch (by: Key, line: string): Doc[] {
    this.seen.push({ op: 'fetch', address: by.pub, line, at: this.now })
    const box = this.#waiting(by.pub)
    this.#boxes.set(by.pub, [])
    return box.map(({ from, body }) => ({ from, body }))
  }
}

export type Seen = 'yes' | 'no' | 'undetermined'

/** Does a value of the protocol connect the two addresses? Two addresses are connected where one wrote to the
 *  other, directly or over others. `undetermined`: one of them never showed at the service. */
export function connected (post: Post, a: string, b: string): Seen {
  const sends = post.seen.filter(s => s.op === 'send')
  const shown = new Set(post.seen.flatMap(s => s.from === undefined ? [s.address] : [s.address, s.from]))
  if (!shown.has(a) || !shown.has(b)) return 'undetermined'
  const reached = new Set([a])
  for (let grown = true; grown;) {
    grown = false
    for (const s of sends) {
      const [x, y] = [s.from!, s.address]
      if (reached.has(x) !== reached.has(y)) { reached.add(x); reached.add(y); grown = true }
    }
  }
  return reached.has(b) ? 'yes' : 'no'
}

/** The named limit beside it: did both addresses show on one connection? */
export function sameLine (post: Post, a: string, b: string): Seen {
  const lines = (x: string): Set<string> => new Set(post.seen.filter(s => (s.op === 'fetch' ? s.address : s.from) === x).map(s => s.line))
  const [la, lb] = [lines(a), lines(b)]
  if (la.size === 0 || lb.size === 0) return 'undetermined'
  return [...la].some(l => lb.has(l)) ? 'yes' : 'no'
}
