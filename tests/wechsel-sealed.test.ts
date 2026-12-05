import { randomBytes } from 'node:crypto'
import { expect, test } from 'vitest'
import { Carrier, RULES, announce, change, copyHoldsNextKey, couple, device, headId, open, receive, renew, seal, send, share, takeRecovery, type Device, type Rules } from '../src/lab/wechsel/model'
import { measure } from '../src/lab/wechsel/sealed-scenarios'
import expected from '../src/lab/wechsel/sealed-scenarios.expected.json'

// A measurement of a model (src/lab/wechsel/model.ts, rule `sealBind`),
// pinned so that a change of a rule shows what moved. Not a requirement.
test('a new relationship bound to a sealed key: what it buys and what it leaves open', () => {
  expect(measure()).toEqual(expected)
})

const SEAL: Rules = { ...RULES, deterministic: true, stateFromSecret: false, sealBind: true }
const TOLD: Rules = { ...SEAL, recoveryByTelling: true }
const orders = <T>(xs: T[]): T[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])))

// What must hold in every order of the events after a laptop without a
// secret opened a relationship. The claim is about devices in their
// regular state (what they drew and what the personal group syncs), at
// whatever head they hold: none of them writes a continuation, honest or
// in foreign hands. And whenever the state reached the holder, the holder
// writes, and the counterpart follows it. A key read from memory is
// another matter (sealed-scenarios.ts).
test('in every order: no device in its regular state writes a continuation of a sealed relationship; the holder does once the state reached it', { timeout: 60_000 }, () => {
  const events = ['the state reaches the holder', 'the holder changes the keys', 'the laptop tries', 'a sibling gets the state and tries', 'the secret is renewed and the laptop is paired again', 'the laptop is lost and tries'] as const
  let holderWroteInOrder = 0
  for (const order of orders([...events])) {
    const c = new Carrier(), [holder, laptop, sibling, b] = [device('holder'), device('laptop'), device('sibling'), device('b')] as [Device, Device, Device, Device]
    renew([holder]); couple(holder, laptop); couple(holder, sibling); renew([b])
    expect(open(laptop, [], SEAL)).toBe('sealed'); open(b, [], SEAL)
    laptop.peer.log = [...b.own.log]; b.peer.log = [...laptop.own.log]; laptop.own.owed = []; b.own.owed = []
    let ownerWrote = false
    const ownerWrites = (): void => {
      expect([order, 'the holder finds the key', copyHoldsNextKey(holder)]).toEqual([order, 'the holder finds the key', true])
      expect([order, 'the holder writes', change(holder, SEAL, [])]).toEqual([order, 'the holder writes', true])
      ownerWrote = true
      send(holder, c, SEAL, 'message', 'from the owner'); for (let i = 0; i < 4; i++) for (const d of [b, holder]) receive(d, c, SEAL)
      // the devices take the owner's entry: from here on they try at the new head
      share(holder, laptop, false); share(holder, sibling, false)   // worst case for a lost laptop: it is handed the entry too
    }
    const tries = (d: Device, e: string): void => { expect([order, e, change(d, SEAL, [])]).toEqual([order, e, false]) }
    for (const e of order) {
      if (e === 'the state reaches the holder') share(laptop, holder, false)
      if (e === 'the holder changes the keys' && holder.own.log.length > 0) { ownerWrites(); holderWroteInOrder++ }
      if (e === 'the laptop tries') tries(laptop, e)
      if (e === 'a sibling gets the state and tries') { share(laptop, sibling, false); tries(sibling, e) }
      if (e === 'the secret is renewed and the laptop is paired again') { renew([holder]); if (!laptop.lost) couple(holder, laptop) }
      if (e === 'the laptop is lost and tries') { laptop.lost = true; tries(laptop, e) }
    }
    // an order in which the holder's turn came before the state: it writes now
    if (!ownerWrote) { share(laptop, holder, false); ownerWrites() }
    tries(laptop, 'the laptop, at the end'); tries(sibling, 'the sibling, at the end')
    expect([order, b.peer.evidence.length]).toEqual([order, 0])
    expect([order, headId(b.peer.log)]).toEqual([order, headId(holder.own.log)])
  }
  expect(holderWroteInOrder).toBe(360)   // in the other half the holder's turn came before the state reached it
})

test('told from afar, a recovery key is taken only if the one held signed it, an own device tells it and it can be used', () => {
  const [holder, laptop, other, fresh] = [device('holder'), device('laptop'), device('other'), device('fresh')] as [Device, Device, Device, Device]
  renew([holder]); couple(holder, laptop); renew([holder])
  renew([other]); renew([other])
  const real = announce(holder), forged = announce(other)
  if (!real || !forged) throw new Error('no announcement')
  const refused = (a: Parameters<typeof takeRecovery>[1], told: Parameters<typeof takeRecovery>[3] = 'by an own device'): void => { expect([a, takeRecovery(laptop, a, TOLD, told), laptop.own.recovery.length]).toEqual([a, false, 1]) }
  refused(forged)
  refused({ ...real, sig: forged.sig })
  refused({ ...real, auth: forged.auth })       // the successor's own signing key is covered by the signature
  refused({ ...real, sig: 'no signature' })
  refused(real, 'not by an own device')
  // signed by the right key, and of no use: no key to seal to, no key to check the next step with
  const signedBy = (h: Device, a: { pub: string, auth: string }): Parameters<typeof takeRecovery>[1] => announce(h, a)!
  // (the last one: an X25519 point of small order, which imports as a key and which the key agreement refuses)
  const smallOrder = Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), Buffer.alloc(32)]).toString('base64url')
  for (const bad of [{ pub: 'no key', auth: real.auth }, { pub: real.auth, auth: real.auth }, { pub: real.pub, auth: 'no key' }, { pub: real.pub, auth: real.pub }, { pub: smallOrder, auth: real.auth }]) {
    refused(signedBy(holder, bad))
    expect(takeRecovery(laptop, signedBy(holder, bad), { ...TOLD, recoveryAuth: false }, 'by an own device')).toBe(false)
  }
  expect(takeRecovery(fresh, real, TOLD, 'by an own device')).toBe(false)     // a device that was told no key takes none
  expect(takeRecovery(laptop, real, TOLD, 'by an own device')).toBe(true)
  expect(takeRecovery(laptop, real, TOLD, 'by an own device')).toBe(false)    // nothing new
  expect(laptop.own.recovery.map((r) => r.pub)).toEqual([laptop.own.recovery[0]!.pub, real.pub])
  expect(announce(device('holds no secret'))).toBeUndefined()
  const one = device('one'); renew([one]); expect(announce(one)).toBeUndefined()
})

test('pairing sets the recovery key, whatever the device held; a device paired late seals to the newest key', () => {
  const [holder, early, late] = [device('holder'), device('early'), device('late')] as [Device, Device, Device]
  renew([holder]); couple(holder, early)
  renew([holder]); renew([holder]); couple(holder, late)
  const newest = announce(holder)!.pub
  expect(late.own.recovery.map((r) => r.pub)).toEqual([newest])
  expect(early.own.recovery[0]!.pub).not.toBe(newest)
  // from afar the early one cannot catch up over two renewals: the one step it is told does not follow the key it holds
  expect(takeRecovery(early, announce(holder)!, TOLD, 'by an own device')).toBe(false)
  couple(holder, early)
  expect(early.own.recovery.map((r) => r.pub)).toEqual([newest])
  // and a device paired late takes the next step from afar
  renew([holder])
  expect(takeRecovery(late, announce(holder)!, TOLD, 'by an own device')).toBe(true)
  open(late, [], TOLD)
  expect(late.own.sealed[0]!.to).toBe(announce(holder)!.pub)
})

test('under the proposed rule nothing told from afar is taken: pairing is the one way', () => {
  const [holder, laptop] = [device('holder'), device('laptop')] as [Device, Device]
  renew([holder]); couple(holder, laptop); renew([holder])
  const before = [...laptop.own.recovery]
  for (const rules of [SEAL, { ...SEAL, recoveryAuth: false }, { ...SEAL, recoveryFromOwn: false }, { ...SEAL, recoveryAuth: false, recoveryFromOwn: false }]) {
    expect(takeRecovery(laptop, announce(holder)!, rules, 'by an own device')).toBe(false)
    expect(laptop.own.recovery).toEqual(before)
  }
  open(laptop, [], SEAL)
  expect(laptop.own.sealed[0]!.to).toBe(before[0]!.pub)
  couple(holder, laptop)
  expect(laptop.own.recovery.map((r) => r.pub)).toEqual([announce(holder)!.pub])
})

test('a recovery key nothing can be sealed to counts as none: the device opens as one that was told no key, and nothing throws', () => {
  for (const pub of ['no key', Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), Buffer.alloc(32)]).toString('base64url')]) {
    const laptop = device('laptop'); laptop.own.recovery = [{ pub, auth: 'no key' }]
    expect(open(laptop, [], SEAL)).toBe('unbound')
    expect(laptop.own.sealed.length).toBe(0)
    const other = device('laptop'); other.own.recovery = [{ pub, auth: 'no key' }]
    expect(open(other, [], { ...SEAL, selfBind: true })).toBe('self-bound')
  }
})

test('a sealed copy opens only under the secret it was sealed to, and only for the commitment it names', () => {
  const [holder, laptop, stranger] = [device('holder'), device('laptop'), device('stranger')] as [Device, Device, Device]
  renew([holder]); couple(holder, laptop); renew([stranger])
  open(laptop, [], SEAL)
  share(laptop, stranger, false); share(laptop, holder, false)
  expect(copyHoldsNextKey(stranger)).toBe(false)
  expect(copyHoldsNextKey(device('knows of no relationship'))).toBe(false)
  expect(copyHoldsNextKey(holder)).toBe(true)
  const s = holder.own.sealed[0]!
  // sealed well, to the right key and for this commitment: another key inside, or something that is no key
  const wrong = [seal(s.to, s.next, randomBytes(32)), seal(s.to, s.next, randomBytes(16)), seal(s.to, s.next, Buffer.alloc(0)), seal(s.to, s.next, randomBytes(64))]
  for (const broken of [...wrong, { ...s, next: 'x' }, { ...s, box: s.box.slice(0, -2) + (s.box.endsWith('AA') ? 'BB' : 'AA') }, { ...s, eph: 'no key' }, { ...s, to: 'another' }, { ...s, box: '' }]) {
    holder.own.sealed = [broken]
    expect([broken, copyHoldsNextKey(holder), change(holder, SEAL, [])]).toEqual([broken, false, false])
  }
  // a broken copy beside the intact one, in either order, and a copy of the same box with other labels, do not hide it
  for (const list of [[wrong[0]!, s], [s, wrong[0]!], [{ ...s, next: 'x' }, s]]) { holder.own.sealed = list; expect(copyHoldsNextKey(holder)).toBe(true) }
  const twice = device('synced twice'); twice.own.secrets = [...holder.own.secrets]
  const bad = device('bad'); share(laptop, bad, false); bad.own.sealed = [{ ...s, next: 'x' }]
  share(bad, twice, false); share(laptop, twice, false)
  expect(copyHoldsNextKey(twice)).toBe(true)
})
