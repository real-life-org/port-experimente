// The cases of the rule in own-rule.ts, as data (own-devices/OWN.md).
//
// A case has a start and steps. Every step, the start's too, names what must
// be seen at it: the answer, the rows of its one write and what was handed to
// the carrier, all three whole and in order. A case names the transitions it
// is about (`needs`), and each of them is carried by one step (`the`); a run
// in which one of them is missing fails the case, whatever else matches.
// The words in `about` and in a transition's text say what is meant; what is
// checked is the step's observation.
import { dig, pair, type Checks, type Doc, type Hand, type Offer, type Step, type Stock } from './own-rule'

export interface Seen { answer: string, wrote: string[], handed: Hand[], called?: Offer[] }
export interface CaseStep { do: Step, see: Seen, the?: string }
/** `pieces`: the case is run with the work on a stock done in pieces (its steps name every piece) */
export interface Case { id: string, about: string, start: CaseStep[], steps: CaseStep[], needs: Record<string, string>, pieces?: boolean }
/** A check taken away: the case that must then fail, the first step that differs, the field that differs there
 *  and what it then is; `also`: later steps of the same case in which the unallowed effect itself shows. */
export interface Mutation { without: keyof Checks, case: string, step: number, field: keyof Seen, value: Seen[keyof Seen], also?: Array<{ step: number, field: keyof Seen, value: Seen[keyof Seen] }> }

const INSTALL = { installation: 'inst-L', admission: 'adm-1', generation: 1, role: 'following' as const }
const ch = (n: number, over: Partial<{ open: boolean, released: boolean, ready: boolean, keyHeld: boolean }> = {}) => ({ label: `pair/${n}`, ownKey: `own-${n}`, peerKey: `peer-${n}`, open: true, released: true, ready: true, keyHeld: true, ...over })
/** a stock with the friend F under one relationship */
const stock = (rev: number, rel: Partial<{ blocked: boolean, channels: ReturnType<typeof ch>[] }> = {}, contacts = [{ id: 'c-F', aliases: [] as string[], rels: ['r-F'] }]): Stock => ({ admission: 'adm-1', generation: 1, rev, contacts, rels: [{ id: 'r-F', blocked: false, channels: [ch(1)], ...rel }] })
const message = (mid: string, body: string, n = 1, from = n): Doc => ({ kind: 'message', digest: dig('doc', mid, body, n, from), toKey: `own-${n}`, fromKey: `peer-${from}`, mid, body })
const ackOf = (act: string, n = 1, from = n): Doc => ({ kind: 'ack', digest: dig('ack', act, from), toKey: `own-${n}`, fromKey: `peer-${from}`, ref: dig('message', act, `peer-${n}`) })
const msg = (act: string, n = 1): Hand => ({ what: 'message', doc: dig('message', act, `peer-${n}`), to: `peer-${n}` })
const ackFor = (digest: string, n = 1): Hand => ({ what: 'ack', doc: digest, to: `peer-${n}` })
const relOf = (f: string, digest: string): Hand => ({ what: 'release', doc: digest, to: f })
const work = (name: string): Hand => ({ what: 'work', doc: dig('work', name), to: 'the-peer' })
const m1key = pair('pair/1', 'm1')
const none: Seen = { answer: '', wrote: [], handed: [] }
const say = (answer: string, wrote: string[] = [], handed: Hand[] = []): Seen => ({ ...none, answer, wrote, handed })
const task = (f: string): string => `task release ${f} given out 1`
const rel = (f: string, d: Doc): Hand => relOf(f, d.digest)
const outc = (d: Doc): string => `outcome of ${d.digest}`
const debt = 'debt to the sister from 1'
const KEPT = 'kept: it is sent when the device is up to date'
const MADE: CaseStep = { do: { t: 'open', as: INSTALL }, see: say('made', ['installation inst-L of adm-1/1 as following']) }
const STOCK1: CaseStep = { do: { t: 'stock', stock: stock(1) }, see: say('applied', ['stock 1']) }
const sendStep = (act: string, text: string, place: number, n = 1): CaseStep => ({ do: { t: 'send', act, contact: 'c-F', text }, see: say('sent', [`send ${act}`, `entry ${place} sent`, `content ${dig('text', text)}`, debt], [msg(act, n)]) })
const m1 = message('m1', 'hello'), a1 = ackOf('a1')

const MAIN = { installation: 'inst-P', admission: 'adm-1', generation: 1, role: 'main' as const }
/** a stock of any shape: relationships with their channels, contacts with their relationships in the phone's order */
const stockOf = (rev: number, rels: Array<{ id: string, blocked?: boolean, channels: ReturnType<typeof ch>[] }>, contacts: Array<{ id: string, aliases?: string[], rels: string[] }>): Stock => ({ admission: 'adm-1', generation: 1, rev, contacts: contacts.map((c) => ({ aliases: [], ...c })), rels: rels.map((r) => ({ blocked: false, ...r })) })
const sendTo = (act: string, contact: string, text: string, place: number, n: number): CaseStep => ({ do: { t: 'send', act, contact, text }, see: say('sent', [`send ${act}`, `entry ${place} sent`, `content ${dig('text', text)}`, debt], [msg(act, n)]) })
/** a message taken as the first on its channel `n`, at entry `place`, from pickup `f` */
const takenRows = (d: Extract<Doc, { kind: 'message' }>, place: number, n = 1): string[] => [`done ${pair(`pair/${n}`, d.mid)}`, `entry ${place} got`, `content ${dig('text', d.body)}`, `content ${d.digest}`, `ack owed for ${d.digest}`, `earned pair/${n}`, debt, outc(d)]
const taken = (f: string, d: Extract<Doc, { kind: 'message' }>, place: number, n = 1): CaseStep => ({ do: { t: 'fetch', fetch: f, doc: d }, see: say('taken', [...takenRows(d, place, n), task(f)], [ackFor(d.digest, n), rel(f, d)]) })
const applied = (s: Stock, ...more: string[]): CaseStep => ({ do: { t: 'stock', stock: s }, see: say('applied', [`stock ${s.rev}`, ...more]) })
const twoRels = (rev: number, first: Partial<Parameters<typeof ch>[1]> = {}): Stock => stockOf(rev, [{ id: 'r-1', channels: [ch(1, first)] }, { id: 'r-2', channels: [ch(2)] }], [{ id: 'c-F', rels: ['r-1', 'r-2'] }])
const twoContacts = (rev: number): Stock => stockOf(rev, [{ id: 'r-F', channels: [ch(1)] }, { id: 'r-G', channels: [ch(2)] }], [{ id: 'c-F', rels: ['r-F'] }, { id: 'c-G', rels: ['r-G'] }])
const m2nd = message('m1', 'hello', 2) as Extract<Doc, { kind: 'message' }>
const m1m = m1 as Extract<Doc, { kind: 'message' }>
const a1on2 = ackOf('a1', 2)
const m9 = message('m9', 'who', 9)
const day = (to: number): CaseStep => ({ do: { t: 'clock', to }, see: say(`day ${to}`) })
const mNew = { ...message('m2', 'new'), sentAt: 31 } as Extract<Doc, { kind: 'message' }>
const kn = (n: number): Extract<Doc, { kind: 'message' }> => message(`k${n}`, `kept ${n}`) as Extract<Doc, { kind: 'message' }>
const heldStep = (f: string, d: Doc): CaseStep => ({ do: { t: 'fetch', fetch: f, doc: d }, see: say('held: not released', [`held ${f} ${d.digest}`, `debt to the phone: ${d.digest}`, task(f)], [rel(f, d)]) })
const m9m = m9 as Extract<Doc, { kind: 'message' }>

export const CASES: Case[] = [
  {
    id: 'whole',
    about: 'a following device from an empty store: made, a stock, a send, its acknowledgement, a message, the mark as read, a restart',
    needs: {
      made: 'the installation is written once',
      send: 'the send, its entry and its content stand in one write, and one message goes to the channel\'s key',
      finding: 'the finding has a place of its own, ends the send, and the release of its pickup is given out after the write',
      taken: 'completion, entry, text, original and the acknowledgement owed stand in one write; then the acknowledgement and the release go out',
      lost: 'a release without an answer stays owed',
      other: 'an answer for another document ends nothing',
      again: 'after the restart the device hands out the acknowledgement it owes and the release it owes; the send that was delivered is not handed out again',
      notFound: 'not found ends the release as released does',
    },
    start: [],
    steps: [
      { ...MADE, the: 'made' },
      STOCK1,
      { ...sendStep('a1', 'hi', 1), the: 'send' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 2 finding', `content ${a1.digest}`, 'send a1 ended: delivered', debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'finding' },
      { do: { t: 'fetch', fetch: 'f2', doc: m1 }, see: say('taken', [`done ${m1key}`, 'entry 3 got', `content ${dig('text', 'hello')}`, `content ${m1.digest}`, `ack owed for ${m1.digest}`, 'earned pair/1', debt, outc(m1), task('f2')], [ackFor(m1.digest), rel('f2', m1)]), the: 'taken' },
      { do: { t: 'released', fetch: 'f1', digest: a1.digest, answer: 'released' }, see: say('released', ['task release f1 done']) },
      { do: { t: 'released', fetch: 'f2', digest: m1.digest, answer: 'lost' }, see: say('still owed'), the: 'lost' },
      { do: { t: 'released', fetch: 'f2', digest: a1.digest, answer: 'not_found' }, see: say('no such release'), the: 'other' },
      { do: { t: 'read', act: 'a2', lines: [m1.digest] }, see: say('marked', ['entry 4 read', debt]) },
      { do: { t: 'restart' }, see: say('down') },
      { do: { t: 'send', act: 'a3', contact: 'c-F', text: 'x' }, see: say('not open') },
      { do: { t: 'open', as: INSTALL }, see: say('opened') },
      { do: { t: 'resume' }, see: say('resumed', [`ack for ${m1.digest} given out 2`, 'task release f2 given out 2'], [ackFor(m1.digest), rel('f2', m1)]), the: 'again' },
      { do: { t: 'released', fetch: 'f2', digest: m1.digest, answer: 'not_found' }, see: say('released', ['task release f2 done']), the: 'notFound' },
    ],
  },
  {
    id: 'two-sends',
    about: 'two sends are open and one is acknowledged: after a restart exactly the other is handed out again',
    needs: { one: 'the acknowledged send is not handed out, the open one is' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1), sendStep('a2', 'ho', 2), { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 3 finding', `content ${a1.digest}`, 'send a1 ended: delivered', debt, outc(a1), task('f1')], [rel('f1', a1)]) }, { do: { t: 'released', fetch: 'f1', digest: a1.digest, answer: 'released' }, see: say('released', ['task release f1 done']) }, { do: { t: 'restart' }, see: say('down') }, { do: { t: 'open', as: INSTALL }, see: say('opened') }],
    steps: [
      { do: { t: 'resume' }, see: say('resumed', ['send a2 attempt 2'], [msg('a2')]), the: 'one' },
    ],
  },
  {
    id: 'role',
    about: 'a following device is asked for an act that is the phone\'s',
    needs: { refused: 'the act is refused before anything is written or handed out', quiet: 'and nothing of it comes at the next resume', again: 'asked again, it is refused for the role, not answered as an act that was done' },
    start: [MADE, STOCK1],
    steps: [
      { do: { t: 'act', name: 'trust' }, see: say('following-device'), the: 'refused' },
      { do: { t: 'resume' }, see: say('resumed'), the: 'quiet' },
      { do: { t: 'act', name: 'trust' }, see: say('following-device'), the: 'again' },
    ],
  },
  {
    id: 'not-released',
    about: 'a contact the phone has scanned and not finished meeting, and the same contact blocked as well',
    needs: { noSend: 'no send to a channel that is not released', kept: 'its message is kept and not shown, and no acknowledgement goes out', keptBlocked: 'blocked as well, it is kept all the same: no acknowledgement for a fresh scan' },
    start: [MADE, { do: { t: 'stock', stock: stock(1, { channels: [ch(1, { released: false })] }) }, see: say('applied', ['stock 1']) }],
    steps: [
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: say('refused: not-released'), the: 'noSend' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('held: not released', [`held f1 ${m1.digest}`, `debt to the phone: ${m1.digest}`, task('f1')], [rel('f1', m1)]), the: 'kept' },
      { do: { t: 'stock', stock: stock(2, { blocked: true, channels: [ch(1, { released: false })] }) }, see: say('applied', ['stock 2']) },
      { do: { t: 'fetch', fetch: 'f2', doc: message('m2', 'again') }, see: say('held: not released', [`held f2 ${message('m2', 'again').digest}`, `debt to the phone: ${message('m2', 'again').digest}`, task('f2')], [rel('f2', message('m2', 'again'))]), the: 'keptBlocked' },
    ],
  },
  {
    id: 'no-ground',
    about: 'a message to a key the stock does not hold, and a document that is the phone\'s to decide',
    needs: { kept: 'kept, not refused', phones: 'the phone\'s work is kept for the phone' },
    start: [MADE, STOCK1],
    steps: [
      { do: { t: 'fetch', fetch: 'f1', doc: message('m9', 'who', 9) }, see: say('held: no ground', [`held f1 ${message('m9', 'who', 9).digest}`, `debt to the phone: ${message('m9', 'who', 9).digest}`, task('f1')], [rel('f1', message('m9', 'who', 9))]), the: 'kept' },
      { do: { t: 'fetch', fetch: 'f2', doc: { kind: 'other', digest: 'd(star)', toKey: 'own-1', fromKey: 'peer-1' } }, see: say('held: the phone\'s', ['held f2 d(star)', 'debt to the phone: d(star)', 'the phone\'s work: d(star)', task('f2')], [relOf('f2', 'd(star)')]), the: 'phones' },
    ],
  },
  {
    id: 'blocked',
    about: 'a contact the phone blocked',
    needs: { noSend: 'no send to a blocked contact', quiet: 'its message is completed and acknowledged, and no entry is written', same: 'the same message in a new document: acknowledged anew, no line', other: 'the same message id with another body is refused, under the block too', after: 'after the block is lifted the completed message does not become a line' },
    start: [MADE, { do: { t: 'stock', stock: stock(1, { blocked: true }) }, see: say('applied', ['stock 1']) }],
    steps: [
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: say('refused: blocked'), the: 'noSend' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('taken, not shown: blocked', [`done ${m1key}`, `ack owed for ${m1.digest}`, outc(m1), task('f1')], [ackFor(m1.digest), rel('f1', m1)]), the: 'quiet' },
      { do: { t: 'fetch', fetch: 'f2', doc: { ...m1, digest: 'd(m1 again)' } }, see: say('known: acknowledged anew, no second line', ['ack owed for d(m1 again)', 'outcome of d(m1 again)', task('f2')], [ackFor('d(m1 again)'), relOf('f2', 'd(m1 again)')]), the: 'same' },
      { do: { t: 'fetch', fetch: 'f3', doc: message('m1', 'another body') }, see: say('refused: the same message id with another body', [outc(message('m1', 'another body')), task('f3')], [rel('f3', message('m1', 'another body'))]), the: 'other' },
      { do: { t: 'stock', stock: stock(2) }, see: say('applied', ['stock 2']) },
      { do: { t: 'fetch', fetch: 'f4', doc: { ...m1, digest: 'd(m1 a third time)' } }, see: say('known: acknowledged anew, no second line', ['ack owed for d(m1 a third time)', 'outcome of d(m1 a third time)', task('f4')], [ackFor('d(m1 a third time)'), relOf('f4', 'd(m1 a third time)')]), the: 'after' },
    ],
  },
  {
    id: 'peer',
    about: 'documents that come in on a channel\'s key from someone who is not its peer, and an acknowledgement that names a send it does not fit',
    needs: { message: 'a message from another peer is refused: no line, no acknowledgement, no readiness', ack: 'an acknowledgement from another peer for a send of this device is no finding', fact: 'an acknowledgement from the peer for a send this device did not make is kept as a fact with a place of its own', still: 'and the send is still open and is handed out again' },
    start: [MADE, { do: { t: 'stock', stock: { ...stock(1), rels: [{ id: 'r-F', blocked: false, channels: [ch(1)] }, { id: 'r-G', blocked: false, channels: [ch(2)] }], contacts: [{ id: 'c-F', aliases: [], rels: ['r-F'] }, { id: 'c-G', aliases: [], rels: ['r-G'] }] } }, see: say('applied', ['stock 1']) }, sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'fetch', fetch: 'f1', doc: message('m1', 'hello', 1, 2) }, see: say('refused: not from the peer of this channel', [outc(message('m1', 'hello', 1, 2)), task('f1')], [rel('f1', message('m1', 'hello', 1, 2))]), the: 'message' },
      { do: { t: 'fetch', fetch: 'f2', doc: { kind: 'ack', digest: 'd(ack by G)', toKey: 'own-2', fromKey: 'peer-2', ref: dig('message', 'a1', 'peer-1') } }, see: say('a fact without a send of this device', ['entry 2 fact', 'content d(ack by G)', debt, 'outcome of d(ack by G)', task('f2')], [relOf('f2', 'd(ack by G)')]), the: 'ack' },
      { do: { t: 'fetch', fetch: 'f3', doc: { kind: 'ack', digest: 'd(ack of the sister\'s)', toKey: 'own-1', fromKey: 'peer-1', ref: 'd(a send of the sister)' } }, see: say('a fact without a send of this device', ['entry 3 fact', 'content d(ack of the sister\'s)', debt, 'outcome of d(ack of the sister\'s)', task('f3')], [relOf('f3', 'd(ack of the sister\'s)')]), the: 'fact' },
      { do: { t: 'resume' }, see: say('resumed', ['send a1 attempt 2', 'task release f1 given out 2', 'task release f2 given out 2', 'task release f3 given out 2'], [msg('a1'), rel('f1', message('m1', 'hello', 1, 2)), relOf('f2', 'd(ack by G)'), relOf('f3', 'd(ack of the sister\'s)')]), the: 'still' },
    ],
  },
  {
    id: 'opening',
    about: 'a store that is a device\'s is opened as something else after a restart',
    needs: { single: 'never as a single holder', halted: 'and nothing happens on it after the halt, also when it is then opened rightly' },
    start: [MADE, STOCK1, { do: { t: 'restart' }, see: say('down') }],
    steps: [
      { do: { t: 'open', as: null }, see: say('halted: a device\'s store, opened as a single holder', ['halt: a device\'s store, opened as a single holder']), the: 'single' },
      { do: { t: 'open', as: INSTALL }, see: say('halted: a device\'s store, opened as a single holder'), the: 'halted' },
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: say('halted: a device\'s store, opened as a single holder') },
    ],
  },
  {
    id: 'halt-open',
    about: 'the same wrong opening while the holder is open and a send is running',
    needs: { halt: 'the wrong opening halts', nothing: 'no send after it', quiet: 'and the running send is not handed out again' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'open', as: { ...INSTALL, installation: 'inst-other' } }, see: say('halted: another installation', ['halt: another installation']), the: 'halt' },
      { do: { t: 'send', act: 'a2', contact: 'c-F', text: 'x' }, see: say('halted: another installation'), the: 'nothing' },
      { do: { t: 'resume' }, see: say('halted: another installation'), the: 'quiet' },
    ],
  },
  {
    id: 'empty',
    about: 'an empty store and no installation to make',
    needs: { refused: 'nothing is made and nothing is halted', then: 'and the store can still be made' },
    start: [],
    steps: [
      { do: { t: 'open', as: null }, see: say('refused: an empty store and no installation to make'), the: 'refused' },
      { ...MADE, the: 'then' },
    ],
  },
  {
    id: 'stock',
    about: 'stocks that are not the next one',
    needs: { older: 'an older stock does nothing', conflict: 'the same revision with other content is a conflict', gap: 'a stock with a gap is not taken', stands: 'and the stock in place still stands: the contact is not blocked' },
    start: [MADE, { do: { t: 'stock', stock: stock(5) }, see: say('applied', ['stock 5']) }],
    steps: [
      { do: { t: 'stock', stock: stock(4, { blocked: true }) }, see: say('older: it never came into place'), the: 'older' },
      { do: { t: 'stock', stock: stock(5) }, see: say('same') },
      { do: { t: 'stock', stock: stock(5, { blocked: true }) }, see: say('conflict'), the: 'conflict' },
      { do: { t: 'stock', stock: stock(6, {}, [{ id: 'c-F', aliases: [], rels: ['r-F', 'r-G'] }]) }, see: say('incomplete: contact c-F names a relationship that is not in the stock'), the: 'gap' },
      { ...sendStep('a1', 'hi', 1), the: 'stands' },
    ],
  },
  {
    id: 'stop',
    about: 'a send is open when the phone\'s next stock retires its channel',
    needs: { stopped: 'the stock ends the send in the same write, with its reason', quiet: 'it is not handed out again', late: 'a late acknowledgement is still a finding, and the stop stays', anew: 'a new send of the person goes to the new channel\'s key' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'stock', stock: stock(2, { channels: [ch(1, { open: false }), ch(2)] }) }, see: say('applied', ['stock 2', 'send a1 stopped: the channel has ended']), the: 'stopped' },
      { do: { t: 'resume' }, see: say('resumed'), the: 'quiet' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 2 finding', `content ${a1.digest}`, debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'late' },
      { ...sendStep('a2', 'again', 3, 2), the: 'anew' },
    ],
  },
  {
    id: 'stop-block',
    about: 'a send is open when the phone blocks the contact, and the block is lifted again before the device resumes',
    needs: { stopped: 'the block ends the send', stays: 'lifting the block does not bring the send back', quiet: 'it is not handed out again', anew: 'a new send of the person goes out' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'stock', stock: stock(2, { blocked: true }) }, see: say('applied', ['stock 2', 'send a1 stopped: blocked']), the: 'stopped' },
      { do: { t: 'stock', stock: stock(3) }, see: say('applied', ['stock 3']), the: 'stays' },
      { do: { t: 'resume' }, see: say('resumed'), the: 'quiet' },
      { ...sendStep('a2', 'again', 2), the: 'anew' },
    ],
  },
  {
    id: 'stop-gone',
    about: 'a send is open when the phone lets the contact go',
    needs: { stopped: 'the stock ends the send', late: 'a late acknowledgement on the key the device still holds is a finding' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'stock', stock: { ...stock(2, { channels: [ch(1, { open: false })] }), contacts: [] } }, see: say('applied', ['stock 2', 'send a1 stopped: the contact is gone']), the: 'stopped' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 2 finding', `content ${a1.digest}`, debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'late' },
    ],
  },
  {
    id: 'main',
    about: 'the first device of a person does the phone\'s work, once per act, and is not opened as a following device',
    needs: { done: 'a main device does the act the following device refuses', once: 'the same act again does nothing', again: 'its work runs and is handed out again at a resume', role: 'the store of a main device is not opened as a following one' },
    start: [{ do: { t: 'open', as: MAIN }, see: say('made', ['installation inst-P of adm-1/1 as main']) }, STOCK1],
    steps: [
      { do: { t: 'act', name: 'trust' }, see: say('done', ['send phone-work trust'], [work('trust')]), the: 'done' },
      { do: { t: 'act', name: 'trust' }, see: say('same act'), the: 'once' },
      { do: { t: 'resume' }, see: say('resumed', ['send phone-work trust attempt 2'], [work('trust')]), the: 'again' },
      { do: { t: 'open', as: { ...MAIN, role: 'following' } }, see: say('halted: another role', ['halt: another role']), the: 'role' },
    ],
  },
  {
    id: 'no-stock',
    about: 'a device that was made and has no stock yet, across a restart',
    needs: { noContact: 'without a stock there is no contact to send to', kept: 'a message that comes in is kept: there is no ground for it', taken: 'the first stock gives it its ground and decides it in the same write: taken, and no longer kept; no second pickup', repeat: 'the pickup that brought it, brought in again, is the duplicate of that', out: 'the acknowledgement owed goes out at the next resume' },
    start: [MADE],
    steps: [
      { do: { t: 'restart' }, see: say('down') },
      { do: { t: 'open', as: INSTALL }, see: say('opened') },
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: say('refused: unknown-contact'), the: 'noContact' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('held: no ground', [`held f1 ${m1.digest}`, `debt to the phone: ${m1.digest}`, task('f1')], [rel('f1', m1)]), the: 'kept' },
      { ...applied(stock(1), ...takenRows(m1m, 1), `held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`), the: 'taken' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('duplicate of: taken', [`ack for ${m1.digest} given out 1`, 'task release f1 given out 2'], [ackFor(m1.digest), rel('f1', m1)]), the: 'repeat' },
      { do: { t: 'resume' }, see: say('resumed', [`ack for ${m1.digest} given out 2`, 'task release f1 given out 3'], [ackFor(m1.digest), rel('f1', m1)]), the: 'out' },
    ],
  },
  {
    id: 'two-rels',
    about: 'a contact with two relationships, the first of which is not ready at first',
    needs: { second: 'the send goes to the first relationship that is ready, here the second', first: 'once the first is ready a new send goes there, in the phone\'s order', both: 'the earlier send stays on its channel and both run', back: 'its acknowledgement comes in on the second channel\'s key and is a finding' },
    start: [MADE, applied(twoRels(1, { ready: false }))],
    steps: [
      { ...sendTo('a1', 'c-F', 'hi', 1, 2), the: 'second' },
      applied(twoRels(2)),
      { ...sendTo('a2', 'c-F', 'ho', 2, 1), the: 'first' },
      { do: { t: 'resume' }, see: say('resumed', ['send a1 attempt 2', 'send a2 attempt 2'], [msg('a1', 2), msg('a2', 1)]), the: 'both' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1on2 }, see: say('delivered', ['entry 3 finding', `content ${a1on2.digest}`, 'send a1 ended: delivered', debt, outc(a1on2), task('f1')], [rel('f1', a1on2)]), the: 'back' },
    ],
  },
  {
    id: 'earned',
    about: 'a channel the stock does not call ready: the device earns readiness by taking a message on it, for that channel only',
    needs: { notYet: 'no send on a channel that is not ready', earns: 'a message taken on it makes it ready for this device', now: 'then the send goes', stays: 'a later stock that still does not call it ready takes nothing away', newHead: 'a new leading channel ends the sends on the old one', notPassed: 'and what was earned on the old channel is not passed on to the new one' },
    start: [MADE, applied(stock(1, { channels: [ch(1, { ready: false })] }))],
    steps: [
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: say('refused: not-ready'), the: 'notYet' },
      { ...taken('f1', m1m, 1), the: 'earns' },
      { ...sendTo('a1', 'c-F', 'hi', 2, 1), the: 'now' },
      applied(stock(2, { channels: [ch(1, { ready: false })] })),
      { ...sendTo('a2', 'c-F', 'ho', 3, 1), the: 'stays' },
      { ...applied(stock(3, { channels: [ch(1, { open: false, ready: false }), ch(3, { ready: false })] }), 'send a1 stopped: the channel has ended', 'send a2 stopped: the channel has ended'), the: 'newHead' },
      { do: { t: 'send', act: 'a3', contact: 'c-F', text: 'hu' }, see: say('refused: not-ready'), the: 'notPassed' },
    ],
  },
  {
    id: 'union',
    about: 'two contacts become one: the second is now an earlier id of the first',
    needs: { kept: 'a send to the contact that became an earlier id is not stopped', runs: 'and runs on its channel', alias: 'a send to the earlier id goes to the one contact, by the phone\'s order of its relationships', line: 'a message on the second relationship\'s channel is taken', detached: 'when the second relationship is no longer the contact\'s, the send on it is stopped', late: 'and its late acknowledgement is still a finding' },
    start: [MADE, applied(twoContacts(1)), sendTo('a1', 'c-G', 'hi', 1, 2)],
    steps: [
      { ...applied(stockOf(2, [{ id: 'r-F', channels: [ch(1)] }, { id: 'r-G', channels: [ch(2)] }], [{ id: 'c-F', aliases: ['c-G'], rels: ['r-F', 'r-G'] }])), the: 'kept' },
      { do: { t: 'resume' }, see: say('resumed', ['send a1 attempt 2'], [msg('a1', 2)]), the: 'runs' },
      { ...sendTo('a2', 'c-G', 'ho', 2, 1), the: 'alias' },
      { ...taken('f1', m2nd, 3, 2), the: 'line' },
      { ...applied(stockOf(3, [{ id: 'r-F', channels: [ch(1)] }, { id: 'r-G', channels: [ch(2, { open: false })] }], [{ id: 'c-F', aliases: ['c-G'], rels: ['r-F'] }]), 'send a1 stopped: the channel has ended'), the: 'detached' },
      { do: { t: 'fetch', fetch: 'f2', doc: a1on2 }, see: say('delivered', ['entry 4 finding', `content ${a1on2.digest}`, debt, outc(a1on2), task('f2')], [rel('f2', a1on2)]), the: 'late' },
    ],
  },
  {
    id: 'rel-gone',
    about: 'a contact keeps one of its two relationships; the other is gone from the stock with its channel',
    needs: { stopped: 'the send on the relationship that is gone is stopped', other: 'a new send goes on the relationship that is left', noMessage: 'a message on the key that is gone is kept: a send\'s way back takes no message', late: 'a late acknowledgement on the send\'s own way back is a finding, across a restart, and the stop stays', quiet: 'the stopped send is not handed out again' },
    start: [MADE, applied(twoRels(1)), sendTo('a1', 'c-F', 'hi', 1, 1)],
    steps: [
      { ...applied(stockOf(2, [{ id: 'r-2', channels: [ch(2)] }], [{ id: 'c-F', rels: ['r-2'] }]), 'send a1 stopped: the channel has ended'), the: 'stopped' },
      { ...sendTo('a2', 'c-F', 'ho', 2, 2), the: 'other' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('held: no ground', [`held f1 ${m1.digest}`, `debt to the phone: ${m1.digest}`, task('f1')], [rel('f1', m1)]), the: 'noMessage' },
      { do: { t: 'restart' }, see: say('down') },
      { do: { t: 'open', as: INSTALL }, see: say('opened') },
      { do: { t: 'fetch', fetch: 'f2', doc: a1 }, see: say('delivered', ['entry 3 finding', `content ${a1.digest}`, debt, outc(a1), task('f2')], [rel('f2', a1)]), the: 'late' },
      { do: { t: 'resume' }, see: say('resumed', ['send a2 attempt 2', 'task release f1 given out 2', 'task release f2 given out 2'], [msg('a2', 2), rel('f1', m1), rel('f2', a1)]), the: 'quiet' },
    ],
  },
  {
    id: 'key-gone',
    about: 'the phone lets the key of an ended channel go, and then the relationship is gone from the stock',
    needs: { letGo: 'a stock that names the key and says it was let go writes that, in the same write as the stop', stays: 'a later stock without the relationship does not bring it back', unopened: 'the late acknowledgement cannot be opened: no finding' },
    start: [MADE, applied(twoRels(1)), sendTo('a1', 'c-F', 'hi', 1, 1)],
    steps: [
      { ...applied(stockOf(2, [{ id: 'r-1', channels: [ch(1, { open: false, keyHeld: false })] }, { id: 'r-2', channels: [ch(2)] }], [{ id: 'c-F', rels: ['r-1', 'r-2'] }]), 'key own-1 let go', 'send a1 stopped: the channel has ended'), the: 'letGo' },
      { ...applied(stockOf(3, [{ id: 'r-2', channels: [ch(2)] }], [{ id: 'c-F', rels: ['r-2'] }])), the: 'stays' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('unopened: the key was let go', [outc(a1), task('f1')], [rel('f1', a1)]), the: 'unopened' },
    ],
  },
  {
    id: 'scan',
    about: 'a message from a contact the phone is still meeting is kept; the phone finishes the encounter; the device takes the kept message without a second pickup',
    needs: { taken: 'the stock that releases the channel decides the kept message in its write: completion, entry, the acknowledgement owed and its end as a kept original', out: 'the acknowledgement goes out at the next resume', once: 'a further resume takes nothing again', repeat: 'the same pickup brought in again is the duplicate of what was taken', known: 'the same message in a new document is acknowledged anew, without a second line' },
    start: [MADE, applied(stock(1, { channels: [ch(1, { released: false })] })), { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('held: not released', [`held f1 ${m1.digest}`, `debt to the phone: ${m1.digest}`, task('f1')], [rel('f1', m1)]) }],
    steps: [
      { ...applied(stock(2), ...takenRows(m1m, 1), `held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`), the: 'taken' },
      { do: { t: 'resume' }, see: say('resumed', [`ack for ${m1.digest} given out 1`, 'task release f1 given out 2'], [ackFor(m1.digest), rel('f1', m1)]), the: 'out' },
      { do: { t: 'resume' }, see: say('resumed', [`ack for ${m1.digest} given out 2`, 'task release f1 given out 3'], [ackFor(m1.digest), rel('f1', m1)]), the: 'once' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('duplicate of: taken', [`ack for ${m1.digest} given out 3`, 'task release f1 given out 4'], [ackFor(m1.digest), rel('f1', m1)]), the: 'repeat' },
      { do: { t: 'fetch', fetch: 'f2', doc: { ...m1, digest: 'd(m1 again)' } }, see: say('known: acknowledged anew, no second line', ['ack owed for d(m1 again)', 'outcome of d(m1 again)', task('f2')], [ackFor('d(m1 again)'), relOf('f2', 'd(m1 again)')]), the: 'known' },
    ],
  },
  {
    id: 'scan-refused',
    about: 'a message from a contact the phone is still meeting is kept; the encounter does not come about and the channel ends',
    needs: { refused: 'the stock that ends the channel refuses the kept message for good in its write: no line, no acknowledgement owed, and it is no longer kept', quiet: 'nothing of it goes out but the release of its pickup', stays: 'the same pickup brought in again is the duplicate of that refusal' },
    start: [MADE, applied(stock(1, { channels: [ch(1, { released: false })] })), { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('held: not released', [`held f1 ${m1.digest}`, `debt to the phone: ${m1.digest}`, task('f1')], [rel('f1', m1)]) }],
    steps: [
      { ...applied(stock(2, { channels: [ch(1, { released: false, open: false })] }), outc(m1), `held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`), the: 'refused' },
      { do: { t: 'resume' }, see: say('resumed', ['task release f1 given out 2'], [rel('f1', m1)]), the: 'quiet' },
      { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('duplicate of: refused: the channel has ended', ['task release f1 given out 3'], [rel('f1', m1)]), the: 'stays' },
    ],
  },
  {
    id: 'kept-stays',
    about: 'two kept originals, one without ground and one that is the phone\'s, through two stocks',
    needs: { stay: 'a stock that gives no ground changes nothing: both stay kept', ground: 'a stock that holds the key gives the first its ground and takes it in its write; the phone\'s stays the phone\'s', out: 'the acknowledgement goes out at the next resume, with the releases of both pickups' },
    start: [MADE, STOCK1,
      { do: { t: 'fetch', fetch: 'f1', doc: m9 }, see: say('held: no ground', [`held f1 ${m9.digest}`, `debt to the phone: ${m9.digest}`, task('f1')], [rel('f1', m9)]) },
      { do: { t: 'fetch', fetch: 'f2', doc: { kind: 'other', digest: 'd(star)', toKey: 'own-1', fromKey: 'peer-1' } }, see: say('held: the phone\'s', ['held f2 d(star)', 'debt to the phone: d(star)', 'the phone\'s work: d(star)', task('f2')], [relOf('f2', 'd(star)')]) }],
    steps: [
      { ...applied(stock(2)), the: 'stay' },
      { ...applied(stockOf(3, [{ id: 'r-F', channels: [ch(1)] }, { id: 'r-H', channels: [ch(9)] }], [{ id: 'c-F', rels: ['r-F'] }, { id: 'c-H', rels: ['r-H'] }]), ...takenRows(m9m, 1, 9), `held f1 ${m9.digest} done`, `debt to the phone ended: f1 ${m9.digest}`), the: 'ground' },
      { do: { t: 'resume' }, see: say('resumed', [`ack for ${m9.digest} given out 1`, 'task release f1 given out 2', 'task release f2 given out 2'], [ackFor(m9.digest, 9), rel('f1', m9), relOf('f2', 'd(star)')]), the: 'out' },
    ],
  },
  {
    id: 'again',
    about: 'the person sends again what was stopped: only then, with a mark that the friend may get it twice, and not once it is known to be delivered',
    needs: { running: 'a send that still runs is not made again', anew: 'once it is stopped, it is made again as a send of its own on the channel that now leads, marked as made again', both: 'the late acknowledgement of the first is still a finding for the first, and the try that still runs is stopped: there is nothing more to deliver', enough: 'what is known to be delivered is not made again', none: 'and there is nothing to make again for an act that was no send' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'send', act: 'a2', contact: 'c-F', text: 'hi', again: 'a1' }, see: say('refused: it is still running'), the: 'running' },
      applied(stock(2, { channels: [ch(1, { open: false }), ch(2)] }), 'send a1 stopped: the channel has ended'),
      { do: { t: 'send', act: 'a2', contact: 'c-F', text: 'hi', again: 'a1' }, see: say('sent', ['send a2 again for a1', 'entry 2 sent', debt], [msg('a2', 2)]), the: 'anew' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 3 finding', `content ${a1.digest}`, 'send a2 stopped: another try was delivered', debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'both' },
      { do: { t: 'send', act: 'a3', contact: 'c-F', text: 'hi', again: 'a1' }, see: say('refused: it was delivered'), the: 'enough' },
      { do: { t: 'send', act: 'a4', contact: 'c-F', text: 'hi', again: 'a9' }, see: say('refused: no such send to make again'), the: 'none' },
    ],
  },
  {
    id: 'stop-restart',
    about: 'a send is open when the phone blocks the contact; the device goes down, the block is lifted while it is down, and the acknowledgement comes late',
    needs: { stopped: 'the block ends the send', stays: 'after the restart, the stock that lifts the block does not bring the send back', quiet: 'the resume hands out nothing of it', late: 'the late acknowledgement is a finding, and the reason of the stop stays', anew: 'a new send of the person goes out' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      { ...applied(stock(2, { blocked: true }), 'send a1 stopped: blocked'), the: 'stopped' },
      { do: { t: 'restart' }, see: say('down') },
      { do: { t: 'open', as: INSTALL }, see: say('opened') },
      { ...applied(stock(3)), the: 'stays' },
      { do: { t: 'resume' }, see: say('resumed'), the: 'quiet' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 2 finding', `content ${a1.digest}`, debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'late' },
      { ...sendStep('a2', 'again', 3), the: 'anew' },
    ],
  },
  {
    id: 'carry',
    about: 'what the device gives out is taken to the carrier as a step of its own, and things happen in between: another giving out, a block, a finding, a restart, the answer to a release',
    needs: { took: 'the carrier takes the first attempt, and that is written', once: 'a giving out is carried once', second: 'the second attempt is another giving out: the order for the first does not use it up', stopped: 'a block that comes after the third attempt was given out: no call is made', report: 'the carrier\'s report of a delivery is noted for the attempt it is of and is no finding', finding: 'the friend\'s acknowledgement is the finding, with what it was checked against', lost: 'a call whose answer is lost is a call that was made', gone: 'what was given out before the holder went down cannot be carried, also after the same thing was given out anew', anew: 'the new giving out can', answered: 'a release that was answered is not taken to the carrier any more', quiet: 'and the same pickup brought in again owes no release' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'carry', hand: msg('a1'), n: 1, answer: 'took' }, see: { ...say('took', ['send a1 carried attempt 1']), called: [{ ...msg('a1'), n: 1 }] }, the: 'took' },
      { do: { t: 'carry', hand: msg('a1'), n: 1, answer: 'took' }, see: say('no such offer'), the: 'once' },
      { do: { t: 'resume' }, see: say('resumed', ['send a1 attempt 2'], [msg('a1')]) },
      { do: { t: 'carry', hand: msg('a1'), n: 1, answer: 'took' }, see: say('no such offer') },
      { do: { t: 'carry', hand: msg('a1'), n: 2, answer: 'took' }, see: { ...say('took', ['send a1 carried attempt 2']), called: [{ ...msg('a1'), n: 2 }] }, the: 'second' },
      { do: { t: 'resume' }, see: say('resumed', ['send a1 attempt 3'], [msg('a1')]) },
      applied(stock(2, { blocked: true }), 'send a1 stopped: blocked'),
      { do: { t: 'carry', hand: msg('a1'), n: 3, answer: 'took' }, see: say('not carried: the send is stopped: blocked'), the: 'stopped' },
      { do: { t: 'report', hand: msg('a1'), n: 2, status: 'delivered' }, see: say('noted', ['send a1 attempt 2 reported: delivered']), the: 'report' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 2 finding', `content ${a1.digest}`, debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'finding' },
      { do: { t: 'carry', hand: rel('f1', a1), n: 1, answer: 'lost' }, see: { ...say('not known whether the carrier took it'), called: [{ ...rel('f1', a1), n: 1 }] }, the: 'lost' },
      { do: { t: 'resume' }, see: say('resumed', ['task release f1 given out 2'], [rel('f1', a1)]) },
      { do: { t: 'restart' }, see: say('down') },
      { do: { t: 'open', as: INSTALL }, see: say('opened') },
      { do: { t: 'resume' }, see: say('resumed', ['task release f1 given out 3'], [rel('f1', a1)]) },
      { do: { t: 'carry', hand: rel('f1', a1), n: 2, answer: 'took' }, see: say('no such offer'), the: 'gone' },
      { do: { t: 'carry', hand: rel('f1', a1), n: 3, answer: 'took' }, see: { ...say('took'), called: [{ ...rel('f1', a1), n: 3 }] }, the: 'anew' },
      { do: { t: 'resume' }, see: say('resumed', ['task release f1 given out 4'], [rel('f1', a1)]) },
      { do: { t: 'released', fetch: 'f1', digest: a1.digest, answer: 'released' }, see: say('released', ['task release f1 done']) },
      { do: { t: 'carry', hand: rel('f1', a1), n: 4, answer: 'took' }, see: say('not carried: the release was answered'), the: 'answered' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('duplicate of: delivered'), the: 'quiet' },
    ],
  },
  {
    id: 'carry-ack',
    about: 'an acknowledgement the device owes, after the relationship is gone from the stock',
    needs: { owed: 'what is owed still goes to the peer it is owed to: the carrier is called, and that it took it is written', void: 'once the carrier took it, the other givings out of the same acknowledgement are void', quiet: 'and it is not given out again at a resume', again: 'a pickup that repeats the document makes it owed again and gives it out again', lost: 'a call for that whose answer is lost leaves it owed', resumed: 'so that the next resume gives it out again' },
    start: [MADE, STOCK1, taken('f1', m1m, 1), { do: { t: 'resume' }, see: say('resumed', [`ack for ${m1.digest} given out 2`, 'task release f1 given out 2'], [ackFor(m1.digest), rel('f1', m1)]) }],
    steps: [
      applied(stockOf(2, [], [])),
      { do: { t: 'carry', hand: ackFor(m1.digest), n: 1, answer: 'took' }, see: { ...say('took', [`ack for ${m1.digest} carried`]), called: [{ ...ackFor(m1.digest), n: 1 }] }, the: 'owed' },
      { do: { t: 'carry', hand: ackFor(m1.digest), n: 2, answer: 'took' }, see: say('no such offer'), the: 'void' },
      { do: { t: 'resume' }, see: say('resumed', ['task release f1 given out 3'], [rel('f1', m1)]), the: 'quiet' },
      { do: { t: 'fetch', fetch: 'f2', doc: m1 }, see: say('duplicate of: taken', [`ack for ${m1.digest} owed again`, `ack for ${m1.digest} given out 3`, task('f2')], [ackFor(m1.digest), rel('f2', m1)]), the: 'again' },
      { do: { t: 'carry', hand: ackFor(m1.digest), n: 3, answer: 'lost' }, see: { ...say('not known whether the carrier took it'), called: [{ ...ackFor(m1.digest), n: 3 }] }, the: 'lost' },
      { do: { t: 'resume' }, see: say('resumed', [`ack for ${m1.digest} given out 4`, 'task release f1 given out 4', 'task release f2 given out 2'], [ackFor(m1.digest), rel('f1', m1), rel('f2', m1)]), the: 'resumed' },
    ],
  },
  {
    id: 'time',
    about: 'a send that is not acknowledged while the days pass',
    needs: { inTime: 'on the last day of its life the send is still given out', late: 'the day after, what was given out is not taken to the carrier', stopped: 'and the next resume stops the send, with that reason', finding: 'an acknowledgement that comes after all is still a finding' },
    start: [MADE, STOCK1, sendStep('a1', 'hi', 1)],
    steps: [
      day(30),
      { do: { t: 'resume' }, see: say('resumed', ['send a1 attempt 2'], [msg('a1')]), the: 'inTime' },
      day(31),
      { do: { t: 'carry', hand: msg('a1'), n: 2, answer: 'took' }, see: say('not carried: the message is past its life'), the: 'late' },
      { do: { t: 'resume' }, see: say('resumed', ['send a1 stopped: past its life']), the: 'stopped' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 2 finding', `content ${a1.digest}`, debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'finding' },
    ],
  },
  {
    id: 'time-kept',
    about: 'a message from a contact the phone is still meeting is kept, and the stock that finishes the encounter comes after the message\'s life',
    needs: { tooLate: 'the stock that would let it be taken is taken too late: the kept message is refused in that write, with no line and no acknowledgement', quiet: 'nothing of it goes out but the release of its pickup', fresh: 'a message written since is taken' },
    start: [MADE, applied(stock(1, { channels: [ch(1, { released: false })] })), { do: { t: 'fetch', fetch: 'f1', doc: m1 }, see: say('held: not released', [`held f1 ${m1.digest}`, `debt to the phone: ${m1.digest}`, task('f1')], [rel('f1', m1)]) }],
    steps: [
      day(31),
      { ...applied(stock(2), outc(m1), `held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`), the: 'tooLate' },
      { do: { t: 'resume' }, see: say('resumed', ['task release f1 given out 2'], [rel('f1', m1)]), the: 'quiet' },
      { ...taken('f2', mNew, 1), the: 'fresh' },
    ],
  },
  {
    id: 'time-ack',
    about: 'an acknowledgement the device owes, while the days pass',
    needs: { inTime: 'on the last day of its time it is still given out', late: 'the day after, what was given out is not taken to the carrier', quiet: 'and it is not given out any more; the release still is', over: 'the document coming again then gets no acknowledgement' },
    start: [MADE, STOCK1, taken('f1', m1m, 1)],
    steps: [
      day(30),
      { do: { t: 'resume' }, see: say('resumed', [`ack for ${m1.digest} given out 2`, 'task release f1 given out 2'], [ackFor(m1.digest), rel('f1', m1)]), the: 'inTime' },
      day(31),
      { do: { t: 'carry', hand: ackFor(m1.digest), n: 2, answer: 'took' }, see: say('not carried: the acknowledgement is past its time'), the: 'late' },
      { do: { t: 'resume' }, see: say('resumed', ['task release f1 given out 3'], [rel('f1', m1)]), the: 'quiet' },
      { do: { t: 'fetch', fetch: 'f2', doc: m1 }, see: say('duplicate of: taken', [task('f2')], [rel('f2', m1)]), the: 'over' },
    ],
  },
  {
    id: 'room',
    about: 'three originals are kept, which is all the device has room for, and a fourth comes',
    needs: { full: 'the fourth is not kept: no outcome, no acknowledgement, and no release, so it stays at the mediator', same: 'a pickup that is kept already is still the kept one', freed: 'the stock that finishes the encounter takes the three and makes room', room: 'the fourth, brought in again, is taken' },
    start: [MADE, applied(stock(1, { channels: [ch(1, { released: false })] })), ...[1, 2, 3].map((n) => heldStep(`f${n}`, kn(n)))],
    steps: [
      { do: { t: 'fetch', fetch: 'f4', doc: kn(4) }, see: say('left at the mediator: no room to keep it'), the: 'full' },
      { do: { t: 'fetch', fetch: 'f1', doc: kn(1) }, see: say('held: not released', ['task release f1 given out 2'], [rel('f1', kn(1))]), the: 'same' },
      { ...applied(stock(2), ...[1, 2, 3].flatMap((n) => [...takenRows(kn(n), n).filter((r) => n === 1 || (r !== 'earned pair/1' && r !== debt)), `held f${n} ${kn(n).digest} done`, `debt to the phone ended: f${n} ${kn(n).digest}`])), the: 'freed' },
      { ...taken('f4', kn(4), 4), see: say('taken', [...takenRows(kn(4), 4).filter((r) => r !== 'earned pair/1'), task('f4')], [ackFor(kn(4).digest), rel('f4', kn(4))]), the: 'room' },
    ],
  },
  {
    id: 'pieces',
    pieces: true,
    about: 'two messages are kept; the stock that lets them be taken comes into place, and its work is done in pieces while other things are asked of the device',
    needs: { placed: 'the stock comes into place in a write of its own, with its work left to do', waits: 'a pickup waits while that work is not done', kept: 'a send is not made and not lost: it is kept', sentLater: 'with the work done the device makes the kept send itself, on the channel the kept message has made ready', first: 'a piece takes the first kept message; its place among the kept is the next one\'s', visible: 'what is taken is there to be read at once: the mark of reading takes the line that is there and not the one still kept', ackGoes: 'what is owed for it goes out while the work goes on, one thing of the round at a time', part: 'the round ends whole: it had no message to leave alone', second: 'the last piece takes the second and ends the work, in one write', goes: 'then the pickup that waited is taken' },
    start: [MADE,
      { do: { t: 'stock', stock: stock(1, { channels: [ch(1, { released: false })] }) }, see: say('applied', ['stock 1', 'work on stock 1 to do']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 1 done']) },
      heldStep('f1', kn(1)), heldStep('f2', kn(2))],
    steps: [
      { do: { t: 'stock', stock: stock(2) }, see: say('applied', ['stock 2', 'work on stock 2 to do']), the: 'placed' },
      { do: { t: 'fetch', fetch: 'f3', doc: kn(3) }, see: say('busy'), the: 'waits' },
      { do: { t: 'send', act: 'a1', contact: 'c-F', text: 'hi' }, see: say(KEPT, ['order a1']), the: 'kept' },
      { do: { t: 'work' }, see: say('worked', ['work on stock 2 at kept 0']) },
      { do: { t: 'work' }, see: say('worked', [...takenRows(kn(1), 1), `held f1 ${kn(1).digest} done`, `debt to the phone ended: f1 ${kn(1).digest}`]), the: 'first' },
      { do: { t: 'read', act: 'r1', lines: [kn(1).digest, kn(2).digest] }, see: say('marked', ['entry 2 read', debt]), the: 'visible' },
      { do: { t: 'resume' }, see: say('resumed: more to look at', [`ack for ${kn(1).digest} given out 1`], [ackFor(kn(1).digest)]), the: 'ackGoes' },
      { do: { t: 'resume' }, see: say('resumed: more to look at', ['task release f1 given out 2'], [rel('f1', kn(1))]) },
      { do: { t: 'resume' }, see: say('resumed', ['task release f2 given out 2'], [rel('f2', kn(2))]), the: 'part' },
      { do: { t: 'work' }, see: say('worked', [...takenRows(kn(2), 3).filter((r) => r !== 'earned pair/1'), `held f2 ${kn(2).digest} done`, `debt to the phone ended: f2 ${kn(2).digest}`, 'work on stock 2 done']), the: 'second' },
      { do: { t: 'work' }, see: say('worked', ['order a1 sent', 'send a1', 'entry 4 sent', `content ${dig('text', 'hi')}`, debt], [msg('a1')]), the: 'sentLater' },
      { ...taken('f3', kn(3), 5), see: say('taken', [...takenRows(kn(3), 5).filter((r) => r !== 'earned pair/1'), task('f3')], [ackFor(kn(3).digest), rel('f3', kn(3))]), the: 'goes' },
    ],
  },
  {
    id: 'pieces-order',
    pieces: true,
    about: 'a message is kept; a stock releases the channel and blocks the contact, and the next stock lifts the block before any piece of work is done',
    needs: { queued: 'the second stock comes into place while the work of the first is not done, and stands behind it', byItsOwn: 'the piece for the kept message goes by the stock it belongs to: completed and acknowledged under the block, never a line', noLine: 'the message coming again under the stock that lifted the block is known and gets no line' },
    start: [MADE,
      { do: { t: 'stock', stock: stock(1, { channels: [ch(1, { released: false })] }) }, see: say('applied', ['stock 1', 'work on stock 1 to do']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 1 done']) },
      heldStep('f1', m1)],
    steps: [
      { do: { t: 'stock', stock: stock(2, { blocked: true }) }, see: say('applied', ['stock 2', 'work on stock 2 to do']) },
      { do: { t: 'stock', stock: stock(3) }, see: say('applied', ['stock 3', 'work on stock 3 to do']), the: 'queued' },
      { do: { t: 'work' }, see: say('worked', ['work on stock 2 at kept 0']) },
      { do: { t: 'work' }, see: say('worked', [`done ${m1key}`, `ack owed for ${m1.digest}`, outc(m1), `held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`, 'work on stock 2 done']), the: 'byItsOwn' },
      { do: { t: 'work' }, see: say('worked', ['work on stock 3 done']) },
      { do: { t: 'fetch', fetch: 'f2', doc: { ...m1, digest: 'd(m1 again)' } }, see: say('known: acknowledged anew, no second line', ['ack owed for d(m1 again)', 'outcome of d(m1 again)', task('f2')], [ackFor('d(m1 again)'), relOf('f2', 'd(m1 again)')]), the: 'noLine' },
    ],
  },
  {
    id: 'pieces-stop',
    pieces: true,
    about: 'a send runs; a stock blocks the contact, the acknowledgement of the send arrives and the next stock lifts the block, all before any piece of work is done',
    needs: { waits: 'the acknowledgement waits: it could come before the stop that is due', held: 'the message that was given out is not taken to the carrier, and the order for it is not used up', stopped: 'the piece for the send writes the stop of the stock that blocked, though the block is lifted since', later: 'the order that waited is now refused for the stop', finding: 'and the acknowledgement, picked up again, is a finding beside the stop' },
    start: [MADE,
      { do: { t: 'stock', stock: stock(1) }, see: say('applied', ['stock 1', 'work on stock 1 to do']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 1 done']) },
      sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'stock', stock: stock(2, { blocked: true }) }, see: say('applied', ['stock 2', 'work on stock 2 to do']) },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('busy'), the: 'waits' },
      { do: { t: 'carry', hand: msg('a1'), n: 1, answer: 'took' }, see: say('busy'), the: 'held' },
      { do: { t: 'stock', stock: stock(3) }, see: say('applied', ['stock 3', 'work on stock 3 to do']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 2 at stops 0']) },
      { do: { t: 'work' }, see: say('worked', ['send a1 stopped: blocked', 'work on stock 2 done']), the: 'stopped' },
      { do: { t: 'work' }, see: say('worked', ['work on stock 3 at stops 0']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 3 done']) },
      { do: { t: 'carry', hand: msg('a1'), n: 1, answer: 'took' }, see: say('not carried: the send is stopped: blocked'), the: 'later' },
      { do: { t: 'fetch', fetch: 'f1', doc: a1 }, see: say('delivered', ['entry 2 finding', `content ${a1.digest}`, debt, outc(a1), task('f1')], [rel('f1', a1)]), the: 'finding' },
    ],
  },
  {
    id: 'pieces-keys',
    pieces: true,
    about: 'a stock says a key was let go, the next stock leaves its relationship out, and a third holds the key again, all before any piece of work is done',
    needs: { ahead: 'the third stock is held to the key the first will have let go, though no piece has written that yet: it is not taken, and the stocks in work stand as they were', letGo: 'the piece for that key then writes that it was let go' },
    start: [MADE,
      { do: { t: 'stock', stock: twoRels(1) }, see: say('applied', ['stock 1', 'work on stock 1 to do']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 1 at keys 1']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 1 done']) }],
    steps: [
      { do: { t: 'stock', stock: twoRels(2, { open: false, keyHeld: false }) }, see: say('applied', ['stock 2', 'work on stock 2 to do']) },
      { do: { t: 'stock', stock: stockOf(3, [{ id: 'r-2', channels: [ch(2)] }], [{ id: 'c-F', rels: ['r-2'] }]) }, see: say('applied', ['stock 3', 'work on stock 3 to do']) },
      { do: { t: 'stock', stock: twoRels(4, { open: false }) }, see: say('refused: the key own-1 was let go and the stock holds it again'), the: 'ahead' },
      { do: { t: 'work' }, see: say('worked', ['key own-1 let go', 'work on stock 2 at keys 1']), the: 'letGo' },
      { do: { t: 'work' }, see: say('worked', ['work on stock 2 done']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 3 done']) },
      { do: { t: 'work' }, see: say('nothing to do') },
    ],
  },
  {
    id: 'kept-send',
    pieces: true,
    about: 'the person sends while the device is being brought up to date: the sends are kept and the device makes them itself afterwards, in their order, by the checks of that day',
    needs: { kept: 'a send made while work on a stock is left is kept, with one row and nothing given out', same: 'the same act with the same input is the same send, kept once', behind: 'a send that comes when the work on the stock is done and an earlier send is still kept is kept behind it', ended: 'a kept send that may not be made when its turn comes ends with the reason and stays to be shown: the stock that blocks is in place', sent: 'a kept send whose turn comes after the block is lifted is made, and its message given out', done: 'then nothing is left to do' },
    start: [MADE,
      { do: { t: 'stock', stock: stock(1) }, see: say('applied', ['stock 1', 'work on stock 1 to do']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 1 done']) },
      sendStep('a1', 'hi', 1)],
    steps: [
      { do: { t: 'stock', stock: stock(2, { blocked: true }) }, see: say('applied', ['stock 2', 'work on stock 2 to do']) },
      { do: { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }, see: say(KEPT, ['order b1']), the: 'kept' },
      { do: { t: 'send', act: 'b1', contact: 'c-F', text: 'ho' }, see: say('same act'), the: 'same' },
      { do: { t: 'send', act: 'b1', contact: 'c-F', text: 'other words' }, see: say('refused: the act stands for another send') },
      { do: { t: 'work' }, see: say('worked', ['work on stock 2 at stops 0']) },
      { do: { t: 'work' }, see: say('worked', ['send a1 stopped: blocked', 'work on stock 2 done']) },
      { do: { t: 'send', act: 'c1', contact: 'c-F', text: 'later' }, see: say(KEPT, ['order c1']), the: 'behind' },
      { do: { t: 'work' }, see: say('worked', ['order b1 not sent: blocked']), the: 'ended' },
      { do: { t: 'stock', stock: stock(3) }, see: say('applied', ['stock 3', 'work on stock 3 to do']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 3 at stops 0']) },
      { do: { t: 'work' }, see: say('worked', ['work on stock 3 done']) },
      { do: { t: 'work' }, see: say('worked', ['order c1 sent', 'send c1', 'entry 2 sent', `content ${dig('text', 'later')}`, debt], [msg('c1')]), the: 'sent' },
      { do: { t: 'work' }, see: say('nothing to do'), the: 'done' },
    ],
  },
]

/** Each check taken away: the case that must then fail, and how. */
export const MUTATIONS: Mutation[] = [
  { without: 'role', case: 'role', step: 0, field: 'answer', value: 'done', also: [{ step: 0, field: 'handed', value: [work('trust')] }, { step: 1, field: 'handed', value: [work('trust')] }] },
  { without: 'opening', case: 'opening', step: 0, field: 'answer', value: 'opened' },
  { without: 'released', case: 'not-released', step: 0, field: 'answer', value: 'sent', also: [{ step: 1, field: 'answer', value: 'taken' }, { step: 1, field: 'handed', value: [ackFor(m1.digest), rel('f1', m1)] }] },
  { without: 'blocked', case: 'blocked', step: 0, field: 'answer', value: 'sent', also: [{ step: 1, field: 'answer', value: 'taken' }] },
  { without: 'ready', case: 'earned', step: 0, field: 'answer', value: 'sent' },
  { without: 'again', case: 'again', step: 0, field: 'answer', value: 'sent' },
  { without: 'last', case: 'carry', step: 7, field: 'answer', value: 'took', also: [{ step: 7, field: 'called', value: [{ ...msg('a1'), n: 3 }] }] },
  { without: 'life', case: 'time', step: 3, field: 'answer', value: 'took', also: [{ step: 3, field: 'called', value: [{ ...msg('a1'), n: 2 }] }] },
  { without: 'room', case: 'room', step: 0, field: 'answer', value: 'held: not released' },
  { without: 'wait', case: 'pieces', step: 1, field: 'answer', value: 'taken' },
  { without: 'queue', case: 'kept-send', step: 6, field: 'answer', value: 'refused: blocked' },
  { without: 'own', case: 'pieces-order', step: 3, field: 'wrote', value: [...takenRows(m1m, 1), `held f1 ${m1.digest} done`, `debt to the phone ended: f1 ${m1.digest}`, 'work on stock 2 done'] },
  { without: 'slot', case: 'room', step: 2, field: 'wrote', value: ['stock 2', ...takenRows(kn(1), 1), `held f1 ${kn(1).digest} done`, `debt to the phone ended: f1 ${kn(1).digest}`, ...takenRows(kn(3), 2).filter((r) => r !== 'earned pair/1' && r !== debt), `held f3 ${kn(3).digest} done`, `debt to the phone ended: f3 ${kn(3).digest}`] },
  { without: 'ahead', case: 'pieces-keys', step: 2, field: 'answer', value: 'applied' },
  { without: 'monotone', case: 'stock', step: 0, field: 'answer', value: 'applied' },
  { without: 'whole', case: 'stock', step: 3, field: 'answer', value: 'applied' },
  { without: 'stop', case: 'stop', step: 0, field: 'wrote', value: ['stock 2'], also: [{ step: 1, field: 'handed', value: [msg('a1')] }] },
  { without: 'end', case: 'whole', step: 3, field: 'wrote', value: ['entry 2 finding', `content ${a1.digest}`, debt, outc(a1), task('f1')], also: [{ step: 12, field: 'handed', value: [msg('a1'), ackFor(m1.digest), rel('f2', m1)] }] },
  { without: 'peer', case: 'peer', step: 0, field: 'answer', value: 'taken', also: [{ step: 1, field: 'answer', value: 'delivered' }] },
  { without: 'body', case: 'blocked', step: 3, field: 'answer', value: 'known: acknowledged anew, no second line' },
  { without: 'task', case: 'whole', step: 7, field: 'answer', value: 'released' },
]
