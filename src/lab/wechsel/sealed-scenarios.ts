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
import { Carrier, RULES, announce, change, couple, device, headId, holdsNextKey, open, receive, renew, seal, send, share, stockUp, takeRecovery, type Device, type Rules } from './model'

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
 *  a safe, the words, the guardians together), and a laptop paired with it. */
const person = (): { holder: Device, laptop: Device } => {
  const [holder, laptop] = [device('holder'), device('laptop')] as [Device, Device]
  renew([holder]); couple(holder, laptop)
  return { holder, laptop }
}

/** The laptop meets someone; no holder is there. `what` says what happens
 *  next. A lost laptop is unlocked in foreign hands. A copy is the key as
 *  someone read it from the laptop's memory while it was drawn. With
 *  `rebind` the holder, once it is there, writes an entry that changes
 *  only the binding. */
function sealed (what: 'nothing' | 'the laptop is lost before its state left it' | 'the laptop is lost after its state left it' | 'a copy is used before the owner changes' | 'a copy is used after the owner changed', rebind = false): Row {
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  laptop.leaks = new Map()
  const opened = meet(laptop, b, SEAL)
  send(laptop, c, SEAL, 'message', 'hello'); settle(c, SEAL, [b, laptop])
  const thief = device('thief'); thief.lost = true
  let wrote = false
  const act = (d: Device, text: string): void => { wrote = change(d, SEAL, []); if (wrote) { send(d, c, SEAL, 'message', text); settle(c, SEAL, [b, holder]) } }
  const copy = (): void => { share(laptop, thief, false); thief.own.update = new Map(laptop.leaks) }
  const ownerChanges = (): boolean => { const ok = change(holder, SEAL, [], rebind); if (ok) { send(holder, c, SEAL, 'message', 'from the owner'); settle(c, SEAL, [b, holder]) } return ok }
  let ownerChanged = false
  if (what === 'the laptop is lost before its state left it') { laptop.lost = true; act(laptop, 'from the lost laptop') }
  else {
    if (what.startsWith('a copy')) copy()
    share(laptop, holder, false)                                               // the state reaches a place the holder reads, sealed copy included
    if (what === 'the laptop is lost after its state left it') { laptop.lost = true; act(laptop, 'from the lost laptop') }
    if (what === 'a copy is used before the owner changes') act(thief, 'from the holder of the copy')
    ownerChanged = ownerChanges()
    if (what === 'a copy is used after the owner changed') act(thief, 'from the holder of the copy')
  }
  const known = holder.own.log.length > 0
  const follows = b.peer.log.length === 1 ? 'nobody new' : known && headId(b.peer.log) === headId(holder.own.log) ? 'the owner' : what.startsWith('a copy') ? 'the holder of the copy' : 'the lost laptop'
  return {
    'the relationship is opened': opened,
    'the laptop holds a key that can write the next entry': laptop.own.update.size > 0,
    'the holder knows of the relationship': known,
    'the holder can write the next entry': ownerChanged,
    'someone else wrote a continuation': wrote,
    'the counterpart follows': follows,
    'the relationship is contested at the counterpart': b.peer.contested,
    'the holder can change the keys again': follows === 'the owner' && change(holder, SEAL, []),
  }
}

/** The main device is gone (not in foreign hands). Two holders restore
 *  apart, each from the same secret and the same state, and both write the
 *  entry that follows the sealed binding. */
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
function backupPlayedBack (kind: 'a stock of prepared bindings' | 'sealed'): Row {
  const rules: Rules = kind === 'sealed' ? SEAL : { ...SEAL, sealBind: false }
  const { holder, laptop } = person()
  if (kind !== 'sealed') { laptop.own.recovery = []; stockUp(holder, laptop, 2) }
  const again = device('laptop, from the backup')
  again.own.stock = laptop.own.stock.map((x) => ({ ...x })); again.own.recovery = [...laptop.own.recovery]
  const first = meet(laptop, device('b'), rules), second = meet(again, device('c'), rules)
  return {
    'the first relationship is opened': first,
    'the second relationship is opened': second,
    'both commit to the same next key': laptop.own.log[0]?.next === again.own.log[0]?.next,
  }
}

/** A holder got into foreign hands and is removed: a new secret, a new
 *  recovery key. The laptop was offline, still holds the old recovery key
 *  and meets someone. `removed` says what the removed holder does. */
function recoveryKeyReplaced (removed: 'does nothing' | 'gets the state and writes first'): Row {
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  const old = device('removed holder'); old.lost = true; old.own.secrets = [...holder.own.secrets]
  renew([holder])
  const news = announce(holder)
  const opened = meet(laptop, b, SEAL)
  const toOld = laptop.own.sealed[0]?.to === laptop.own.recovery[0]?.pub
  let wrote = false
  if (removed === 'gets the state and writes first') { share(laptop, old, false); wrote = change(old, SEAL, []); if (wrote) { send(old, c, SEAL, 'message', 'from the removed holder'); settle(c, SEAL, [b]) } }
  share(laptop, holder, false)
  const ownerChanged = change(holder, SEAL, [])
  if (ownerChanged) { send(holder, c, SEAL, 'message', 'from the owner'); settle(c, SEAL, [b, holder]) }
  const ownerStands = b.peer.log.length > 1 && headId(b.peer.log) === headId(holder.own.log)
  if (ownerStands) old.own.log = [...holder.own.log]                           // worst case: the removed holder is handed the entry that stands
  return {
    'the relationship is opened': opened,
    'its key is sealed to the old recovery key': toOld,
    'the removed holder wrote a continuation': wrote,
    'the holder can write the next entry': ownerChanged,
    'the counterpart follows': ownerStands ? 'the owner' : wrote ? 'the removed holder' : 'nobody new',
    'the relationship is contested at the counterpart': b.peer.contested,
    'the removed holder can write after the owner\'s entry stands': ownerStands ? change(old, SEAL, []) : 'not applicable',
    'the laptop takes the new recovery key when it is told': news !== undefined && takeRecovery(laptop, news, SEAL),
  }
}

/** An own device in foreign hands, still admitted, tells the laptop a
 *  recovery key of its own. Then the laptop meets someone. */
function wrongRecoveryKey (recoveryAuth: boolean): Row {
  const rules: Rules = { ...SEAL, recoveryAuth }
  const c = new Carrier(), { holder, laptop } = person(), b = device('b')
  const tablet = device('tablet'); tablet.lost = true; renew([tablet]); renew([tablet])
  const forged = announce(tablet)
  const took = forged !== undefined && takeRecovery(laptop, forged, rules)
  meet(laptop, b, rules)
  share(laptop, tablet, false); share(laptop, holder, false)                    // the personal group syncs to every admitted device
  const tabletWrote = change(tablet, rules, [])
  if (tabletWrote) { send(tablet, c, rules, 'message', 'from the tablet'); settle(c, rules, [b]) }
  const ownerChanged = change(holder, rules, [])
  if (ownerChanged) { send(holder, c, rules, 'message', 'from the owner'); settle(c, rules, [b, holder]) }
  return {
    'the laptop takes the recovery key it is told': took,
    'the device in foreign hands can write the next entry': tabletWrote,
    'the holder can write the next entry': ownerChanged,
    'the counterpart follows': b.peer.log.length === 1 ? 'nobody new' : ownerChanged && headId(b.peer.log) === headId(holder.own.log) ? 'the owner' : 'the device in foreign hands',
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
function copyChecked (copy: 'as the laptop sealed it' | 'does not hold the committed key'): Row {
  const { holder, laptop } = person()
  meet(laptop, device('b'), SEAL)
  const s = laptop.own.sealed[0]
  if (copy === 'does not hold the committed key' && s) laptop.own.sealed[0] = seal(s.to, s.next, randomBytes(32))   // sealed well, to the right key, for this commitment: another key inside
  share(laptop, holder, false)
  const entries = holder.own.log.length
  return {
    'the holder finds the committed key in the copy': holdsNextKey(holder),
    'the check wrote an entry': holder.own.log.length !== entries,
    'the holder can write the next entry': change(holder, SEAL, []),
  }
}

export function measure (): Record<string, Row> {
  return {
    'sealed: the laptop meets someone, later the holder changes the keys': sealed('nothing'),
    'sealed: the laptop is lost before its state left it': sealed('the laptop is lost before its state left it'),
    'sealed: the laptop is lost after its state left it': sealed('the laptop is lost after its state left it'),
    'sealed: the key was read from memory when it was drawn and is used before the owner changes': sealed('a copy is used before the owner changes'),
    'the same; used after the owner changed': sealed('a copy is used after the owner changed'),
    'the same; the owner\'s change is an entry that changes the binding only, the copy is used before it': sealed('a copy is used before the owner changes', true),
    'the same; the copy is used after it': sealed('a copy is used after the owner changed', true),
    'two holders restore apart and each changes the keys': twoRestoreApart(false),
    'two holders restore apart and each changes the binding only': twoRestoreApart(true),
    'a laptop from an old backup opens a second relationship: a stock of prepared bindings': backupPlayedBack('a stock of prepared bindings'),
    'the same: sealed': backupPlayedBack('sealed'),
    'the recovery key was replaced while the laptop was offline': recoveryKeyReplaced('does nothing'),
    'the same; the removed holder gets the state and writes first': recoveryKeyReplaced('gets the state and writes first'),
    'an own device in foreign hands tells the laptop a recovery key of its own': wrongRecoveryKey(true),
    'the same; a device takes whatever recovery key it is told': wrongRecoveryKey(false),
    'a stranger seals a key to the person\'s recovery key': strangerSeals(),
    'the holder checks a sealed copy when the relationship reaches it': copyChecked('as the laptop sealed it'),
    'the same; the copy does not hold the committed key': copyChecked('does not hold the committed key'),
  }
}
