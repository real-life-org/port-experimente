// The cases of FIND.md. Every observation has three outcomes; what the bench compares with is its own record of
// the copy (`Owner.data`), which no party of a run reads.
import { Holder, hash, key } from '../blind-holder/holder'
import { Keeper, Owner, Phone, PIECE, notePlace, slot, type Found, type Rules, type Way } from './keepers'
import { DAY, Post, WAITING, connected, sameLine, type Seen } from './post'

const SECRET = 'the secret of recovery'
/** a text of this many characters, the same in every run */
const text = (n: number, of = 'a'): string => of.repeat(n)

export interface World { post: Post; note: Holder; owner: Owner; keepers: Keeper[]; way: Way; rules: Partial<Rules> }

/** A person with a copy and three keepers who all have it and have said so. */
export function world (way: Way, rules: Partial<Rules> = {}, characters = 2 * PIECE + 100, names = ['Ben', 'Clara', 'Dana']): World {
  const post = new Post()
  // (the holder of the note counts writes per key and has no rule to make room; the bench gives it room enough)
  const note = new Holder({ limit: 1000 })
  const owner = new Owner('Anna', SECRET, way, rules)
  const keepers = names.map(n => new Keeper(n, rules))
  owner.grow(text(characters))
  for (const k of keepers) owner.take(k, post)
  const w = { post, note, owner, keepers, way, rules }
  settle(w)
  if (way === 'note') owner.note(note)
  return w
}

/** Everybody is awake in turn until every keeper has all there is. How many times the keepers had to wake. */
export function settle (w: World, most = 20): number {
  for (let round = 1; round <= most; round++) {
    w.owner.lay(w.post)
    w.post.now += 1
    for (const k of w.keepers) k.wake(w.post)
    w.post.now += 1
    w.owner.hear(w.post)
    if ([...w.owner.keepers.keys()].every(n => w.owner.kept(n) === 'yes')) return round
  }
  return most
}

/** Is the copy back? yes: whole, and what the person had last. no: the phone has a list and not all it names, or
 *  what it put together is not what she had. undetermined: no list came; asleep and gone cannot be told apart. */
export function back (w: World, found: Found): Seen {
  if (found.whole === 'undetermined') return 'undetermined'
  return found.whole === 'yes' && found.data === w.owner.data ? 'yes' : 'no'
}

function phone (w: World, name = 'first'): Phone { return new Phone(name, SECRET, w.way, w.rules) }
function ask (w: World, p: Phone, awake: readonly Keeper[]): void {
  if (w.way === 'remember') { if (awake[0] !== undefined) p.meet(awake[0], w.owner.name); return }
  p.ask(w.post, w.note)
  w.post.now += 5
  for (const k of awake) k.wake(w.post)
  w.post.now += 1
  p.collect(w.post)
}

/** One keeper is awake, two sleep. */
export function oneAnswers (way: Way, rules: Partial<Rules> = {}): Record<string, Seen | number> {
  const w = world(way, rules)
  const p = phone(w)
  const t = w.post.now
  ask(w, p, [w.keepers[1]!])
  return { 'the copy is back': back(w, p.found()), 'hours until then': w.post.now - t }
}

/** All sleep for eight days; then one opens the app. */
export function allAsleep (way: Exclude<Way, 'remember'>, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  const p = phone(w)
  p.ask(w.post, w.note)
  for (let day = 1; day <= 8; day++) { w.post.now += DAY; p.again(w.post, w.note) }
  w.keepers[0]!.wake(w.post)
  w.post.now += 1
  p.collect(w.post)
  return { 'the copy is back': back(w, p.found()) }
}

/** The keeper answers at once, and the phone fetches nothing for eight days: the answer has run out. It asks again. */
export function answerRanOut (way: Exclude<Way, 'remember'>, characters = 2 * PIECE + 100, rules: Partial<Rules> = {}): Record<string, Seen | number> {
  const w = world(way, rules, characters, ['Ben'])
  const p = phone(w)
  p.ask(w.post, w.note)
  w.keepers[0]!.wake(w.post)
  w.post.now += 8 * DAY
  p.collect(w.post)
  const before = back(w, p.found())
  let wakes = 0
  while (back(w, p.found()) !== 'yes' && wakes < 10) {
    p.again(w.post, w.note)
    w.post.now += 1; w.keepers[0]!.wake(w.post); wakes++
    w.post.now += 1; p.collect(w.post)
  }
  return { 'the copy is back after eight days': before, 'and after it asked again': back(w, p.found()), 'times the keeper woke for that': wakes }
}

/** A contact is made a keeper and first fetches eight days later: the word that made him one has run out. */
export function lateKeeper (way: Way, days: number, rules: Partial<Rules> = {}): Record<string, Seen | number> {
  const post = new Post()
  const owner = new Owner('Anna', SECRET, way, rules)
  const ben = new Keeper('Ben', rules)
  owner.grow(text(PIECE))
  owner.take(ben, post)
  owner.lay(post)
  post.now += days * DAY
  const w: World = { post, note: new Holder({ limit: 1000 }), owner, keepers: [ben], way, rules }
  settle(w, 3)
  return { 'he keeps the copy': owner.kept('Ben'), 'pieces he has': ben.sees('Anna').pieces }
}

/** The only keeper who is awake has a new phone. `carried`: what he kept for others came along. */
export function keeperNewPhone (way: Way, carried: boolean, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  if (!carried) w.keepers[0]!.lose()
  const p = phone(w)
  ask(w, p, [w.keepers[0]!])
  return { 'the copy is back': back(w, p.found()) }
}

/** She met every keeper again shortly before the loss: the relations have new addresses. */
export function renewed (way: Way, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  for (const k of w.keepers) w.owner.renew(k.name, w.post, w.note)
  settle(w)
  const p = phone(w)
  ask(w, p, w.keepers)
  return { 'the copy is back': back(w, p.found()) }
}

/** A keeper was removed and another taken in his place. The removed one keeps what he had and is awake first.
 *  `silent`: he fetches what comes to his address and answers nothing. Otherwise he answers with his old copy. */
export function removedKeeper (way: Way, silent: boolean, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  const [gone, ...stay] = w.keepers
  gone!.keepsAnyway = true
  gone!.silent = silent
  w.owner.drop(gone!.name, w.post)
  const fresh = new Keeper('Emil', rules)
  w.owner.take(fresh, w.post)
  w.owner.grow(text(PIECE, 'b'))
  w.keepers = [...stay, fresh]
  settle(w)
  if (way === 'note') w.owner.note(w.note)
  const p = phone(w)
  // (the two who stayed sleep; the removed one wakes before the new one)
  ask(w, p, way === 'remember' ? [fresh] : [gone!, fresh])
  return { 'the copy is back': back(w, p.found()) }
}

/** A removed keeper kept his address. The copy grew, the new keeper hands over a part, and the phone asks again.
 *  What do the requests tell the removed one about pieces he never had? */
export function removedIsTold (rules: Partial<Rules> = {}): Record<string, Seen | number> {
  const w = world('pickup', rules, 100, ['Ben', 'Clara'])
  const [ben, clara] = w.keepers
  ben!.keepsAnyway = true
  ben!.silent = true
  const old = new Set(ben!.holds.get('Anna')!.pieces.keys())
  w.owner.drop('Ben', w.post)
  w.owner.grow(text(101 * PIECE, 'b'))
  w.keepers = [clara!]
  settle(w)
  const p = phone(w)
  p.ask(w.post)
  w.post.now += 1; ben!.wake(w.post); clara!.wake(w.post)
  w.post.now += 1; p.collect(w.post)
  w.post.now += 6 * DAY
  p.again(w.post)
  w.post.now += 1; ben!.wake(w.post); clara!.wake(w.post)
  w.post.now += 1; p.collect(w.post)
  const news = new Set(ben!.told.flat().filter(id => !old.has(id)))
  return { 'requests the removed keeper fetched': ben!.told.length, 'names of pieces he never had, told to him': news.size, 'the copy is back': back(w, p.found()) }
}

/** The place of the note has run out at the service. */
export function noteGone (rules: Partial<Rules> = {}): Record<string, Seen | number> {
  const w = world('note', rules)
  w.note.expire(notePlace(SECRET))
  const p = phone(w)
  ask(w, p, w.keepers)
  return { 'the copy is back': back(w, p.found()), 'keepers it could ask': p.asked }
}

/** One keeper has slept for more than a week, and what was laid for him has run out at the service; the others
 *  have the new copy. `only`: nobody but him answers. */
export function behind (way: Way, only: boolean, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  const [old, ...rest] = w.keepers
  w.owner.grow(text(PIECE, 'b'))
  w.keepers = rest
  settle(w)
  w.post.now += 8 * DAY
  w.keepers = [old!, ...rest]
  const p = phone(w)
  ask(w, p, only ? [old!] : way === 'remember' ? [rest[0]!] : [old!, rest[0]!])
  const f = p.found()
  return { 'the copy is back': back(w, f), 'the phone has a whole copy': f.whole, 'and it is the last one': f.version === undefined ? 'undetermined' : f.version === w.owner.version ? 'yes' : 'no' }
}

/** A keeper answers with rubbish under the names of the pieces, after an honest one has answered. */
export function spoiled (way: Exclude<Way, 'remember'>, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  w.keepers[1]!.spoils = true
  const p = phone(w)
  ask(w, p, [w.keepers[0]!, w.keepers[1]!])
  return { 'the copy is back': back(w, p.found()) }
}

/** Two new phones ask at the same time, and know nothing of each other. */
export function twoPhones (way: Exclude<Way, 'remember'>, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  const [a, b] = [phone(w, 'first'), phone(w, 'second')]
  a.ask(w.post, w.note); b.ask(w.post, w.note)
  w.post.now += 5
  for (const k of w.keepers) k.wake(w.post)
  w.post.now += 1
  a.collect(w.post); b.collect(w.post)
  return { 'the first has the copy': back(w, a.found()), 'the second has the copy': back(w, b.found()) }
}

/** Somebody who knows an address of a keeper (the operator does) asks there for the copy, and fills it up. */
export function stranger (rules: Partial<Rules> = {}): Record<string, Seen | number> {
  const w = world('pickup', rules)
  const s = key(hash('a stranger'))
  const box = slot(SECRET, 0).box.pub
  w.post.send(s, box, JSON.stringify({ t: 'ask', reply: s.pub, have: [], sig: 'ff'.repeat(64) }), 'a stranger')
  for (let i = 1; i < WAITING; i++) w.post.send(s, box, 'x', 'a stranger')
  const p = phone(w)
  ask(w, p, [w.keepers[0]!])
  const handed = w.post.fetch(s, 'a stranger').length
  return { 'the stranger is handed the sealed copy': handed > 0 ? 'yes' : 'no', 'pieces he was handed': handed, 'the copy is back all the same': back(w, p.found()) }
}

/** What the service of the mailboxes can connect, after laying, loss, asking and answering. Values of the protocol
 *  first; what one connection shows is the named limit beside it. */
export function postSees (way: Exclude<Way, 'remember'>, rules: Partial<Rules> = {}): Record<string, Seen> {
  const w = world(way, rules)
  const [ben, clara] = [w.owner.keepers.get('Ben')!, w.owner.keepers.get('Clara')!]
  const p = phone(w)
  ask(w, p, w.keepers)
  const [first, second] = way === 'pickup' ? [slot(SECRET, ben.slot).box.pub, slot(SECRET, clara.slot).box.pub] : [ben.rel.theirs, clara.rel.theirs]
  return {
    'a value connects her relations to two keepers': connected(w.post, ben.rel.mine.pub, clara.rel.mine.pub),
    'a value connects the addresses two keepers are asked at': connected(w.post, first, second),
    'a value connects the address a keeper is asked at with his relation to her': way === 'pickup' ? connected(w.post, first, ben.rel.theirs) : 'undetermined',
    'named limit: one connection fetches both of these': way === 'pickup' ? sameLine(w.post, first, ben.rel.theirs) : 'undetermined',
    'named limit: one connection asks two keepers': sameLine(w.post, p.replies[ben.slot]!.pub, p.replies[clara.slot]!.pub)
  }
}

/** What a keeper can tell from the size of what he keeps: two persons, one keeper. */
export function keeperSees (characters: readonly [number, number], rules: Partial<Rules> = {}): { pieces: [number, number]; tellsThemApart: Seen } {
  const seen = characters.map(n => {
    const w = world('pickup', rules, n, ['Ben'])
    return w.keepers[0]!.sees(w.owner.name)
  })
  const [a, b] = [seen[0]!, seen[1]!]
  return { pieces: [a.pieces, b.pieces], tellsThemApart: a.pieces === 0 || b.pieces === 0 ? 'undetermined' : a.pieces === b.pieces && a.characters === b.characters ? 'no' : 'yes' }
}

/** May the app say "kept"? Before the keeper has answered, and after. */
export function saysKept (way: Way): Record<string, Seen> {
  const post = new Post()
  const owner = new Owner('Anna', SECRET, way)
  const ben = new Keeper('Ben')
  owner.grow(text(PIECE))
  owner.take(ben, post)
  owner.lay(post)
  const before = owner.kept('Ben')
  ben.wake(post); owner.hear(post)
  const after = owner.kept('Ben')
  owner.drop('Ben', post)
  return { 'laid at the service, the keeper asleep': before, 'the keeper has answered': after, 'the keeper was removed': owner.kept('Ben') }
}

/** A copy as large as that of a person with 300 relations (RECOVERY.md). How often a keeper has to wake until he
 *  has it, and until a new phone has it back from him, with the limit of the service on waiting documents. */
export function large (characters: number, rules: Partial<Rules> = {}): { pieces: number; megabytes: number; wakesToKeep: number; wakesToHandBack: number; back: Seen } {
  const post = new Post()
  const owner = new Owner('Anna', SECRET, 'pickup', rules)
  const ben = new Keeper('Ben', rules)
  owner.grow(text(characters))
  owner.take(ben, post)
  const w: World = { post, note: new Holder(), owner, keepers: [ben], way: 'pickup', rules }
  const wakesToKeep = settle(w, 50)
  const p = phone(w)
  p.ask(post)
  let wakesToHandBack = 0
  while (back(w, p.found()) !== 'yes' && wakesToHandBack < 50) {
    post.now += 1; ben.wake(post); wakesToHandBack++
    post.now += 1; p.collect(post)
  }
  const sees = ben.sees('Anna')
  return { pieces: sees.pieces, megabytes: Math.round(sees.characters / 100_000) / 10, wakesToKeep, wakesToHandBack, back: back(w, p.found()) }
}
