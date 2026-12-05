// Scenarios for one rule of model.ts: a device that holds no change secret
// binds a new relationship to a key it draws, seals that key to the
// person's public recovery key and keeps no plaintext (`sealBind`). Asked
// for a person that has no main device day to day: the change secret lies
// with holders that are fetched in an emergency only, so a key a device
// bound itself to would never be handed over.
//
// Each scenario returns plain facts. A measurement of the model, not of
// the library.
import { randomBytes } from 'node:crypto'
import { Carrier, RULES, announce, change, copyHoldsNextKey, couple, device, headId, open, receive, renew, seal, send, share, stockUp, takeRecovery, type Device, type Rules } from './model'

export type Row = Record<string, string | number | boolean>
const SEAL: Rules = { ...RULES, deterministic: true, stateFromSecret: false, sealBind: true }
const settle = (c: Carrier, rules: Rules, devs: Device[], rounds = 6): void => { for (let i = 0; i < rounds; i++) for (const d of devs) receive(d, c, rules) }
const reads = (d: Device, text: string): boolean => d.inbox.includes(text)
/** `a` opened a relationship and meets `b`. */
const meet = (a: Device, b: Device, rules: Rules): string => {
  renew([b])
  const how = open(a, [], rules); open(b, [], rules)
  a.peer.log = [...b.own.log]; b.peer.log = [...a.own.log]; a.own.owed = []; b.own.owed = []
  return how
}
/** A holder of the change secret that is not there day to day (a token in
 *  a safe, the words, the guardians together), and a laptop paired with it
 *  in person. */
const person = (): { holder: Device, laptop: Device } => {
  const [holder, laptop] = [device('holder'), device('laptop')] as [Device, Device]
  renew([holder]); couple(holder, laptop)
  return { holder, laptop }
}
/** Whose continuation the counterpart holds: compared with each writer's own head. */
const followed = (b: Device, writers: Array<[string, Device]>): string => {
  if (b.peer.log.length === 1) return 'nobody new'
  return writers.find(([, d]) => d.own.log.length > 1 && headId(d.own.log) === headId(b.peer.log))?.[0] ?? 'someone else'
}

/** The laptop meets someone; no holder is there. Then the laptop is lost,
 *  unlocked, before or after its state reached a place the holder reads. */
function laptopLost (when: 'never' | 'before its state left it' | 'after its state left it', onlyTheBinding = false): Row {
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  const opened = meet(laptop, b, SEAL)
  const keyInState = laptop.own.update.size > 0
  if (when !== 'before its state left it') share(laptop, holder, false)
  let wrote = false, heard = false
  if (when !== 'never') {
    laptop.lost = true
    wrote = change(laptop, SEAL, [])
    send(laptop, c, SEAL, 'message', 'from the lost laptop'); settle(c, SEAL, [b])
    heard = reads(b, 'from the lost laptop')
  }
  const known = holder.own.log.length > 0
  const ownerWrote = known && change(holder, SEAL, [], onlyTheBinding)
  if (ownerWrote) { send(holder, c, SEAL, 'message', 'from the owner'); settle(c, SEAL, [b, holder]) }
  if (when !== 'never') { send(laptop, c, SEAL, 'message', 'again from the lost laptop'); settle(c, SEAL, [b, holder]) }
  return {
    'the relationship is opened': opened,
    'the laptop\'s state holds a key that can write the next entry': keyInState,
    'the lost laptop wrote a continuation': when === 'never' ? 'not applicable' : wrote,
    'the counterpart takes what the lost laptop writes as the person': when === 'never' ? 'not applicable' : heard,
    'the holder knows of the relationship': known,
    'the holder wrote the next entry': ownerWrote,
    'the counterpart follows': followed(b, [['the owner', holder], ['the lost laptop', laptop]]),
    'after that the counterpart takes what the lost laptop writes': when === 'never' ? 'not applicable' : reads(b, 'again from the lost laptop'),
    'the relationship is contested at the counterpart': b.peer.contested,
  }
}

/** Someone read the laptop's memory while it drew the key, and holds the
 *  laptop's state of the relationship as well (everyday keys, addresses).
 *  `when` says when that copy is used. With `rebind` the owner's entry
 *  changes the binding only. */
function copiedKey (when: 'before the owner wrote' | 'after the owner wrote, before the counterpart knows of it' | 'after the counterpart knows of it', rebind: boolean): Row {
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  laptop.leaks = new Map()
  meet(laptop, b, SEAL)
  const thief = device('thief'); thief.lost = true
  share(laptop, thief, false); thief.own.update = new Map(laptop.leaks)
  share(laptop, holder, false)
  let wrote = false
  const use = (): void => { wrote = change(thief, SEAL, []); if (wrote) { send(thief, c, SEAL, 'message', 'from the holder of the copy'); settle(c, SEAL, [b]) } }
  if (when === 'before the owner wrote') use()
  const ownerWrote = change(holder, SEAL, [], rebind)
  if (when === 'after the owner wrote, before the counterpart knows of it') use()
  send(holder, c, SEAL, 'message', 'from the owner'); settle(c, SEAL, [b, holder])
  if (when === 'after the counterpart knows of it') { use(); settle(c, SEAL, [b, holder]) }
  return {
    'the holder of the copy holds a change secret': thief.own.secrets.length > 0,
    'the holder of the copy wrote a continuation': wrote,
    'the owner wrote the next entry': ownerWrote,
    'the counterpart follows': followed(b, [['the owner', holder], ['the holder of the copy', thief]]),
    'the relationship is contested at the counterpart': b.peer.contested,
  }
}

/** The holders are restored twice, apart, each from the same secret and
 *  the same state, and both write the entry that follows the sealed binding. */
function twoRestoreApart (onlyTheBinding: boolean): Row {
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  meet(laptop, b, SEAL)
  const [x, y] = [device('restored from the words'), device('restored by the guardians')] as [Device, Device]
  for (const d of [x, y]) { d.own.secrets = [...holder.own.secrets]; share(laptop, d, false) }
  const both = change(x, SEAL, [], onlyTheBinding) && change(y, SEAL, [], onlyTheBinding)
  send(x, c, SEAL, 'message', 'from x'); send(y, c, SEAL, 'message', 'from y'); settle(c, SEAL, [b, x, y])
  return {
    'both could write': both,
    'both wrote the same entry': headId(x.own.log) === headId(y.own.log),
    'the counterpart refused a continuation': b.peer.evidence.length > 0,
    'the relationship is contested at the counterpart': b.peer.contested,
  }
}

/** A laptop is set back to an old backup and opens a second relationship. */
function backupPlayedBack (kind: 'a stock of prepared bindings' | 'sealed' | 'sealed, with a stock left on the laptop'): Row {
  const rules: Rules = kind === 'a stock of prepared bindings' ? { ...SEAL, sealBind: false } : SEAL
  const { holder, laptop } = person()
  if (kind !== 'sealed') stockUp(holder, laptop, 2)
  const again = device('laptop, from the backup')
  again.own.stock = laptop.own.stock.map((x) => ({ ...x })); again.own.recovery = [...laptop.own.recovery]
  const first = meet(laptop, device('b'), rules), second = meet(again, device('c'), rules)
  return {
    'the first relationship is opened': first,
    'the second relationship is opened': second,
    'both commit to the same next key': laptop.own.log[0]?.next === again.own.log[0]?.next,
  }
}

/** Under `sealBind`, a device that was told no recovery key meets someone. */
function toldNoRecoveryKey (selfBind: boolean): Row {
  const laptop = device('laptop')
  const opened = meet(laptop, device('b'), { ...SEAL, selfBind })
  return { 'the relationship is opened': opened, 'the laptop\'s state holds a key that can write the next entry': laptop.own.update.size > 0 }
}

/** A holder got into foreign hands and is removed: a new secret, a new
 *  recovery key. The laptop was offline, still holds the old recovery key
 *  and meets someone. The removed holder holds the old secret and gets the
 *  laptop's whole state of the relationship. `order` says who writes first.
 *  `owner` says what the owner's holder holds: every secret, or the newest
 *  only (restored from a wrapping made after the renewal). */
function recoveryKeyReplaced (order: 'the owner writes first' | 'the removed holder writes first', owner: 'holds every secret' | 'holds the newest secret only'): Row {
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  const old = device('removed holder'); old.lost = true; old.own.secrets = [...holder.own.secrets]
  renew([holder])
  const opened = meet(laptop, b, SEAL)
  const toOld = laptop.own.sealed[0]?.to === laptop.own.recovery[0]?.pub
  share(laptop, old, false)                                                    // the same state for both: log, label, sealed copy
  const writer = owner === 'holds every secret' ? holder : device('restored holder')
  if (writer !== holder) writer.own.secrets = holder.own.secrets.slice(-1)
  share(laptop, writer, false)
  const write = (d: Device, text: string): boolean => { const ok = change(d, SEAL, []); if (ok) { send(d, c, SEAL, 'message', text); settle(c, SEAL, [b, writer]) } return ok }
  let removedWrote = false, ownerWrote = false
  if (order === 'the removed holder writes first') { removedWrote = write(old, 'from the removed holder'); ownerWrote = write(writer, 'from the owner') }
  else { ownerWrote = write(writer, 'from the owner'); removedWrote = write(old, 'from the removed holder') }
  const follows = followed(b, [['the owner', writer], ['the removed holder', old]])
  // worst case for what comes after: the removed holder is handed the entry that stands, with the state it already holds
  let after: boolean | string = 'not applicable'
  if (follows === 'the owner') { const next = device('removed holder, later'); next.lost = true; next.own.secrets = [...old.own.secrets]; share(laptop, next, false); share(writer, next, false); after = change(next, SEAL, []) }
  return {
    'the relationship is opened': opened,
    'its key is sealed to the old recovery key': toOld,
    'the owner wrote the next entry': ownerWrote,
    'the removed holder wrote a continuation': removedWrote,
    'the counterpart follows': follows,
    'the relationship is contested at the counterpart': b.peer.contested,
    'the removed holder can write on the entry of the owner that stands': after,
  }
}

/** A recovery key told from afar, measured to show what such a way would
 *  need. The owner's holder renewed the secret while the laptop was
 *  offline. Someone else tells the laptop another key, before or after the
 *  owner's announcement arrives; what the delivery says about each teller
 *  is given. Then the laptop meets someone. */
function toldARecoveryKey (teller: 'an own device in foreign hands, with a key of its own' | 'a removed holder, not through an own device' | 'a removed holder, through an own device in foreign hands', ownersArrives: 'first' | 'second', rules: Rules): Row {
  // (`rules` has `recoveryByTelling` on, except in the row that shows the proposed rule)
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  const removed = device('removed holder'); removed.own.secrets = [...holder.own.secrets]
  renew([holder])
  const mine = announce(holder)
  if (!mine) throw new Error('no announcement')
  const attacker = teller.startsWith('an own device') ? device('tablet') : removed
  if (attacker === removed) renew([removed])                                   // a successor of its own, signed with the right it still holds
  else { renew([attacker]); renew([attacker]) }                                // a key of its own, signed with nothing the laptop knows
  const theirs = announce(attacker)
  if (!theirs) throw new Error('no announcement')
  let took = false, tookOwners = false
  const owners = (): void => { tookOwners = takeRecovery(laptop, mine, rules, 'by an own device') }
  const others = (): void => { took = takeRecovery(laptop, theirs, rules, teller === 'a removed holder, not through an own device' ? 'not by an own device' : 'by an own device') }
  if (ownersArrives === 'first') { owners(); others() } else { others(); owners() }
  meet(laptop, b, rules)
  const to = laptop.own.sealed[0]?.to
  share(laptop, attacker, false); share(laptop, holder, false)
  const attackerWrote = change(attacker, rules, [])
  if (attackerWrote) { send(attacker, c, rules, 'message', 'from the other one'); settle(c, rules, [b]) }
  return {
    'the laptop takes the owner\'s new key': tookOwners,
    'the laptop takes the other key': took,
    'the next relationship is sealed to': to === mine.pub ? 'the owner\'s new key' : to === theirs.pub ? 'the other key' : 'the old key',
    'the other one can write that relationship\'s next entry': attackerWrote,
    'the owner can write it': change(holder, rules, []),
  }
}

/** The rule the notes propose: a recovery key comes by pairing only. A
 *  holder was removed and the secret renewed. A laptop paired before the
 *  renewal meets someone, and so does a second laptop paired after it.
 *  (That pairing again replaces the key on one and the same device is held
 *  by tests/wechsel-sealed.test.ts.) */
function pairedAfter (): Row {
  const { holder, laptop } = person(), again = device('second laptop, paired after the renewal')
  const removed = device('removed holder'); removed.lost = true; removed.own.secrets = [...holder.own.secrets]
  renew([holder])
  const newest = announce(holder)?.pub
  meet(laptop, device('b'), SEAL)
  couple(holder, again); meet(again, device('c'), SEAL)
  const opens = (from: Device): boolean => { const d = device('removed holder, with the state'); d.lost = true; d.own.secrets = [...removed.own.secrets]; share(from, d, false); return change(d, SEAL, []) }
  const owner = (from: Device): boolean => { const d = device('holder, with the state'); d.own.secrets = [...holder.own.secrets]; share(from, d, false); return change(d, SEAL, []) }
  return {
    'paired before the renewal: a new relationship is sealed to the new key': laptop.own.sealed[0]?.to === newest,
    'the removed holder can write its next entry': opens(laptop),
    'the owner can write it': owner(laptop),
    'paired after the renewal: a new relationship is sealed to the new key': again.own.sealed[0]?.to === newest,
    'the removed holder can write that one\'s next entry': opens(again),
    'the owner can write that one': owner(again),
  }
}

/** A stranger who knows the person's public recovery key opens a
 *  relationship of its own and seals its next key to it. */
function strangerSeals (): Row {
  const { holder, laptop } = person(), stranger = device('stranger')
  stranger.own.recovery = [...laptop.own.recovery]
  const opened = meet(stranger, device('b'), SEAL)
  share(stranger, holder, false)                                               // the record reaches the holder by some way
  return {
    'the stranger\'s relationship is opened': opened,
    'the holder can open the copy and write the next entry': change(holder, SEAL, []),
  }
}

/** The copy does not hold the committed key (a fault, or a laptop that was
 *  not honest when it drew the key). The holder can tell when the
 *  relationship first reaches it, without writing an entry. */
function copyChecked (copy: 'as the laptop sealed it' | 'sealed well, with another key inside'): Row {
  const { holder, laptop } = person()
  meet(laptop, device('b'), SEAL)
  const s = laptop.own.sealed[0]
  if (copy === 'sealed well, with another key inside' && s) laptop.own.sealed[0] = seal(s.to, s.next, randomBytes(32))
  share(laptop, holder, false)
  const entries = holder.own.log.length
  const found = copyHoldsNextKey(holder)
  return {
    'the holder finds the committed key in the copy': found,
    'the check wrote an entry': holder.own.log.length !== entries,
    'the holder can write the next entry': change(holder, SEAL, []),
  }
}

export function measure (): Record<string, Row> {
  const TOLD: Rules = { ...SEAL, recoveryByTelling: true }, FROM_ANYONE: Rules = { ...TOLD, recoveryFromOwn: false }, UNCHECKED: Rules = { ...TOLD, recoveryAuth: false }
  return {
    'the laptop meets someone, later the holder changes the keys': laptopLost('never'),
    'the laptop is lost before its state left it': laptopLost('before its state left it'),
    'the laptop is lost after its state left it': laptopLost('after its state left it'),
    'the same; the holder\'s entry changes the binding only': laptopLost('after its state left it', true),
    'a key read from memory when it was drawn is used before the owner wrote': copiedKey('before the owner wrote', false),
    'the same; used after the owner wrote, before the counterpart knows of it': copiedKey('after the owner wrote, before the counterpart knows of it', false),
    'the same; used after the counterpart knows of it': copiedKey('after the counterpart knows of it', false),
    'the same three with an owner\'s entry that changes the binding only: before the owner wrote': copiedKey('before the owner wrote', true),
    'binding only: after the owner wrote, before the counterpart knows of it': copiedKey('after the owner wrote, before the counterpart knows of it', true),
    'binding only: after the counterpart knows of it': copiedKey('after the counterpart knows of it', true),
    'the holders are restored twice, apart, and each changes the keys': twoRestoreApart(false),
    'the holders are restored twice, apart, and each changes the binding only': twoRestoreApart(true),
    'a laptop from an old backup opens a second relationship: a stock of prepared bindings': backupPlayedBack('a stock of prepared bindings'),
    'the same: sealed': backupPlayedBack('sealed'),
    'the same: sealed, with a stock left on the laptop': backupPlayedBack('sealed, with a stock left on the laptop'),
    'a device that was told no recovery key meets someone': toldNoRecoveryKey(false),
    'the same; such a device binds itself': toldNoRecoveryKey(true),
    'a holder was removed while the laptop was offline: the owner writes first': recoveryKeyReplaced('the owner writes first', 'holds every secret'),
    'the same; the removed holder writes first': recoveryKeyReplaced('the removed holder writes first', 'holds every secret'),
    'the same; the owner tries first, restored with the newest secret only': recoveryKeyReplaced('the owner writes first', 'holds the newest secret only'),
    'a holder was removed: a laptop paired before the renewal, and one paired after it': pairedAfter(),
    'by pairing only: a removed holder tells a successor through an own device in foreign hands, before the owner\'s arrives': toldARecoveryKey('a removed holder, through an own device in foreign hands', 'second', SEAL),
    'told from afar: an own device in foreign hands tells a key of its own': toldARecoveryKey('an own device in foreign hands, with a key of its own', 'first', TOLD),
    'the same; the signature of the key before is not checked': toldARecoveryKey('an own device in foreign hands, with a key of its own', 'first', UNCHECKED),
    'told from afar: a removed holder tells a successor, not through an own device, before the owner\'s arrives': toldARecoveryKey('a removed holder, not through an own device', 'second', TOLD),
    'the same; a device takes a signed key from anyone': toldARecoveryKey('a removed holder, not through an own device', 'second', FROM_ANYONE),
    'told from afar: a removed holder tells a successor through an own device in foreign hands, after the owner\'s arrived': toldARecoveryKey('a removed holder, through an own device in foreign hands', 'first', TOLD),
    'the same, before the owner\'s arrives': toldARecoveryKey('a removed holder, through an own device in foreign hands', 'second', TOLD),
    'a stranger seals a key to the person\'s recovery key': strangerSeals(),
    'the holder checks a sealed copy when the relationship reaches it': copyChecked('as the laptop sealed it'),
    'the same; the copy is sealed well, with another key inside': copyChecked('sealed well, with another key inside'),
  }
}
