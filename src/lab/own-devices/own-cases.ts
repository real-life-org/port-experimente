// The cases of the rule in own-rule.ts, as data (own-devices/OWN.md). A case
// is a start (steps that are not judged) and a list of steps, each with what
// must be seen at it: the answer, the rows of its one write, and what was
// handed to the carrier, all three whole and in order. A step that names
// `the` carries the transition the case is about; a run that does not see it
// fails the case, whatever else matches.
import { dig, type Checks, type Doc, type Step, type Stock } from './own-rule'

export interface Seen { answer: string, wrote: string[], handed: string[] }
export interface CaseStep { do: Step, see: Seen, the?: string }
export interface Case { id: string, about: string, start: Step[], steps: CaseStep[] }
/** A check taken away, and where a case must then fail: the first step whose observation changes. */
export interface Mutation { without: keyof Checks, case: string, step: number, then: string }

const INSTALL = { installation: 'inst-L', admission: 'adm-1', generation: 1, role: 'following' as const }
const ch = (n: number, over: Partial<{ open: boolean, released: boolean, ready: boolean, keyHeld: boolean }> = {}) => ({ label: `pair/${n}`, ownKey: `own-${n}`, peerKey: `peer-${n}`, open: true, released: true, ready: true, keyHeld: true, ...over })
/** a stock with the friend F under one relationship */
const stock = (rev: number, rel: Partial<{ blocked: boolean, channels: ReturnType<typeof ch>[] }> = {}, contacts = [{ id: 'c-F', aliases: [] as string[], rels: ['r-F'] }]): Stock => ({ admission: 'adm-1', generation: 1, rev, contacts, rels: [{ id: 'r-F', blocked: false, channels: [ch(1)], ...rel }] })
const message = (mid: string, body: string, n = 1): Doc => ({ kind: 'message', digest: dig('doc', mid, body, n), toKey: `own-${n}`, fromKey: `peer-${n}`, mid, body })
const ackOf = (act: string, n = 1): Doc => ({ kind: 'ack', digest: dig('ack', act), toKey: `own-${n}`, fromKey: `peer-${n}`, ref: dig('message', act, `peer-${n}`) })
const opened: Step[] = [{ t: 'open', as: INSTALL }]
const withStock: Step[] = [...opened, { t: 'stock', stock: stock(1) }]
const debt = 'debt to the sister from 1'
const m1 = message('m1', 'hello'), a1 = ackOf('a1')

export const CASES: Case[] = [
  {
    id: 'whole',
    about: 'a following device from an empty store: made, a stock, a send, its acknowledgement, a message, the mark as read, a restart',
    start: [],
    steps: [
      { do: { t: 'open', as: INSTALL }, see: { answer: 'made', wrote: ['installation inst-L of adm-1/1 as following'], handed: [] }, the: 'the installation is written once' },
      { do: { t: 'stock', stock: stock(1) }, see: { answer: 'applied', wrote: ['stock 1', 'follow stops, held'], handed: [] } },
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: { answer: 'sent', wrote: ['send a1', 'entry 1 sent', `content ${dig('text', 'hi')}`, debt], handed: [`message ${dig('message', 'a1', 'peer-1')} → peer-1`] }, the: 'the send, its entry and its content stand in one write, and one message goes to the channel\'s key' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: { answer: 'delivered', wrote: ['entry 2 finding', `content ${a1.digest}`, 'send a1 ended: delivered', debt, 'task release f1'], handed: [] }, the: 'the finding has a place of its own, ends the send, and stands with the release that is owed' },
      { do: { t: 'fetch', fetch: 'f2', doc: m1 }, see: { answer: 'taken', wrote: ['done pair/1|m1', 'entry 3 got', `content ${dig('text', 'hello')}`, `content ${m1.digest}`, `ack owed for ${m1.digest}`, 'earned pair/1', debt, 'task release f2'], handed: [`ack for ${m1.digest} → peer-1`] }, the: 'completion, entry, text, original, the acknowledgement owed and the release owed stand in one write' },
      { do: { t: 'released', fetch: 'f1', answer: 'released' }, see: { answer: 'released', wrote: ['task release f1 done'], handed: [] } },
      { do: { t: 'released', fetch: 'f2', answer: 'lost' }, see: { answer: 'still owed', wrote: [], handed: [] }, the: 'a release without an answer stays owed' },
      { do: { t: 'read', act: 'a2', lines: [m1.digest] }, see: { answer: 'marked', wrote: ['entry 4 read', debt], handed: [] } },
      { do: { t: 'restart' }, see: { answer: 'down', wrote: [], handed: [] } },
      { do: { t: 'send', act: 'a3', contact: 'c-F', text: 'x' }, see: { answer: 'not open', wrote: [], handed: [] } },
      { do: { t: 'open', as: INSTALL }, see: { answer: 'opened', wrote: [], handed: [] } },
      { do: { t: 'resume' }, see: { answer: 'resumed', wrote: [], handed: [`ack for ${m1.digest} → peer-1`, 'release f2'] }, the: 'after the restart the device hands out the acknowledgement it owes and the release it owes; the send that was delivered is not handed out again' },
      { do: { t: 'released', fetch: 'f2', answer: 'not_found' }, see: { answer: 'released', wrote: ['task release f2 done'], handed: [] }, the: 'not found ends the task as released does' },
    ],
  },
  {
    id: 'role',
    about: 'a following device is asked for an act that is the phone\'s',
    start: withStock,
    steps: [
      { do: { t: 'act', name: 'trust' }, see: { answer: 'following-device', wrote: [], handed: [] }, the: 'the act is refused before anything is written or handed out' },
      { do: { t: 'resume' }, see: { answer: 'resumed', wrote: [], handed: [] }, the: 'and nothing of it comes at the next resume' },
    ],
  },
  {
    id: 'not-released',
    about: 'a contact the phone has scanned and not finished meeting',
    start: [...opened, { t: 'stock', stock: stock(1, { channels: [ch(1, { released: false, ready: false })] }) }],
    steps: [
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: { answer: 'refused: not-released', wrote: [], handed: [] }, the: 'no send to a channel that is not released' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: { answer: 'held: not released', wrote: [`held f1 ${m1.digest}`, 'task release f1', `debt to the phone: ${m1.digest}`], handed: [] }, the: 'its message is kept and not shown, and no acknowledgement goes out' },
    ],
  },
  {
    id: 'no-ground',
    about: 'a message to a key the stock does not hold, and a document that is the phone\'s to decide',
    start: withStock,
    steps: [
      { do: { t: 'fetch', fetch: 'f1', doc: message('m9', 'who', 9) }, see: { answer: 'held: no ground', wrote: [`held f1 ${dig('doc', 'm9', 'who', 9)}`, 'task release f1', `debt to the phone: ${dig('doc', 'm9', 'who', 9)}`], handed: [] }, the: 'kept, not refused' },
      { do: { t: 'fetch', fetch: 'f2', doc: { kind: 'other', digest: 'd(star)', toKey: 'own-1', fromKey: 'peer-1' } }, see: { answer: 'held: the phone\'s', wrote: ['held f2 d(star)', 'task release f2', 'debt to the phone: d(star)'], handed: [] }, the: 'the phone\'s work is kept for the phone' },
    ],
  },
  {
    id: 'blocked',
    about: 'a contact the phone blocked',
    start: [...opened, { t: 'stock', stock: stock(1, { blocked: true }) }],
    steps: [
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: { answer: 'refused: blocked', wrote: [], handed: [] }, the: 'no send to a blocked contact' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: { answer: 'taken, not shown: blocked', wrote: ['done pair/1|m1', `ack owed for ${m1.digest}`, 'task release f1'], handed: [`ack for ${m1.digest} → peer-1`] }, the: 'its message is completed and acknowledged, and no entry is written' },
    ],
  },
  {
    id: 'opening',
    about: 'a store that is a device\'s is opened as something else',
    start: [...withStock, { t: 'restart' }],
    steps: [
      { do: { t: 'open', as: null }, see: { answer: 'halted: a device\'s store, opened as a single holder', wrote: [], handed: [] }, the: 'never as a single holder' },
      { do: { t: 'open', as: INSTALL }, see: { answer: 'halted: a device\'s store, opened as a single holder', wrote: [], handed: [] } },
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: { answer: 'not open', wrote: [], handed: [] }, the: 'and nothing happens after the halt' },
    ],
  },
  {
    id: 'stock',
    about: 'stocks that are not the next one',
    start: [...opened, { t: 'stock', stock: stock(5) }],
    steps: [
      { do: { t: 'stock', stock: stock(4, { blocked: true }) }, see: { answer: 'older', wrote: [], handed: [] }, the: 'an older stock does nothing' },
      { do: { t: 'stock', stock: stock(5) }, see: { answer: 'same', wrote: [], handed: [] } },
      { do: { t: 'stock', stock: stock(5, { blocked: true }) }, see: { answer: 'conflict', wrote: [], handed: [] }, the: 'the same revision with other content is a conflict' },
      { do: { t: 'stock', stock: stock(6, {}, [{ id: 'c-F', aliases: [], rels: ['r-F', 'r-G'] }]) }, see: { answer: 'incomplete: contact c-F names a relationship that is not in the stock', wrote: [], handed: [] }, the: 'a stock with a gap is not taken' },
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: { answer: 'sent', wrote: ['send a1', 'entry 1 sent', `content ${dig('text', 'hi')}`, debt], handed: [`message ${dig('message', 'a1', 'peer-1')} → peer-1`] }, the: 'and the stock in place still stands: the contact is not blocked' },
    ],
  },
  {
    id: 'stop',
    about: 'a send is open when the phone\'s next stock retires its channel',
    start: [...withStock, { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }],
    steps: [
      { do: { t: 'stock', stock: stock(2, { channels: [ch(1, { open: false }), ch(2)] }) }, see: { answer: 'applied', wrote: ['stock 2', 'follow stops, held'], handed: [] } },
      { do: { t: 'resume' }, see: { answer: 'resumed', wrote: ['send a1 stopped: the channel has ended'], handed: [] }, the: 'the send is stopped with its reason and is not handed out again' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: { answer: 'delivered', wrote: ['entry 2 finding', `content ${a1.digest}`, debt, 'task release f1'], handed: [] }, the: 'a late acknowledgement is still a finding' },
      { do: { t: 'send', act: 'a2', contact: 'c-F', text: 'again' }, see: { answer: 'sent', wrote: ['send a2', 'entry 3 sent', `content ${dig('text', 'again')}`, debt], handed: [`message ${dig('message', 'a2', 'peer-2')} → peer-2`] }, the: 'a new send of the person goes to the new channel\'s key' },
    ],
  },
]

/** Each check taken away, and the first step of the named case that must then be seen otherwise. */
export const MUTATIONS: Mutation[] = [
  { without: 'role', case: 'role', step: 0, then: 'done' },
  { without: 'released', case: 'not-released', step: 0, then: 'refused: not-ready' },
  { without: 'blocked', case: 'blocked', step: 0, then: 'sent' },
  { without: 'opening', case: 'opening', step: 0, then: 'opened' },
  { without: 'monotone', case: 'stock', step: 0, then: 'applied' },
  { without: 'whole', case: 'stock', step: 3, then: 'applied' },
  { without: 'stop', case: 'stop', step: 1, then: 'resumed' },
]
