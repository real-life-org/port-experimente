import { randomBytes } from 'node:crypto'
import { expect, test } from 'vitest'
import { Carrier, RULES, announce, change, couple, device, headId, holdsNextKey, open, receive, renew, seal, send, share, takeRecovery, type Device, type Rules } from '../src/lab/wechsel/model'
import { measure } from '../src/lab/wechsel/sealed-scenarios'
import expected from '../src/lab/wechsel/sealed-scenarios.expected.json'

// A measurement of a model (src/lab/wechsel/model.ts, rule `sealBind`),
// pinned so that a change of a rule shows what moved. Not a requirement.
test('a new relationship bound to a sealed key: what it buys and what it leaves open', () => {
  expect(measure()).toEqual(expected)
})

const SEAL: Rules = { ...RULES, deterministic: true, stateFromSecret: false, sealBind: true }
const orders = <T>(xs: T[]): T[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])))

// What must hold in every order of the events after a laptop without a
// secret opened a relationship: the laptop, honest or in foreign hands,
// never writes a continuation, and neither does a device that only holds
// what the personal group syncs; once the holder's entry reached the
// counterpart, the counterpart follows the holder.
test('in every order: no device without the secret writes a continuation of a sealed relationship', { timeout: 60_000 }, () => {
  const events = ['the state reaches the holder', 'the holder changes the keys', 'the laptop tries', 'a sibling gets the state and tries', 'the secret is renewed and the laptop is told', 'the laptop is lost and tries'] as const
  for (const order of orders([...events])) {
    const c = new Carrier(), [holder, laptop, sibling, b] = [device('holder'), device('laptop'), device('sibling'), device('b')] as [Device, Device, Device, Device]
    renew([holder]); couple(holder, laptop); couple(holder, sibling); renew([b])
    expect(open(laptop, [], SEAL)).toBe('sealed'); open(b, [], SEAL)
    laptop.peer.log = [...b.own.log]; b.peer.log = [...laptop.own.log]; laptop.own.owed = []; b.own.owed = []
    let ownerWrote = false
    for (const e of order) {
      if (e === 'the state reaches the holder') share(laptop, holder, false)
      if (e === 'the holder changes the keys' && holder.own.log.length > 0) {
        expect([order, holdsNextKey(holder)]).toEqual([order, true])
        if (change(holder, SEAL, [])) { ownerWrote = true; send(holder, c, SEAL, 'message', 'from the owner'); for (let i = 0; i < 4; i++) for (const d of [b, holder]) receive(d, c, SEAL) }
      }
      if (e === 'the laptop tries') expect([order, e, change(laptop, SEAL, [])]).toEqual([order, e, false])
      if (e === 'a sibling gets the state and tries') { share(laptop, sibling, false); expect([order, e, change(sibling, SEAL, [])]).toEqual([order, e, false]) }
      if (e === 'the secret is renewed and the laptop is told') { renew([holder]); const a = announce(holder); expect(a !== undefined && takeRecovery(laptop, a, SEAL)).toBe(true) }
      if (e === 'the laptop is lost and tries') { laptop.lost = true; expect([order, e, change(laptop, SEAL, [])]).toEqual([order, e, false]) }
    }
    expect([order, b.peer.evidence.length]).toEqual([order, 0])
    if (ownerWrote) expect([order, headId(b.peer.log)]).toEqual([order, headId(holder.own.log)])
  }
})

test('a recovery key is taken only if the one before signed it; a device that was told none takes none', () => {
  const [holder, laptop, other, fresh] = [device('holder'), device('laptop'), device('other'), device('fresh')] as [Device, Device, Device, Device]
  renew([holder]); couple(holder, laptop); renew([holder])
  renew([other]); renew([other])
  const real = announce(holder), forged = announce(other)
  if (!real || !forged) throw new Error('no announcement')
  expect(takeRecovery(laptop, forged, SEAL)).toBe(false)
  expect(takeRecovery(laptop, { ...real, sig: forged.sig }, SEAL)).toBe(false)
  expect(takeRecovery(laptop, { ...real, auth: forged.auth }, SEAL)).toBe(false)     // the successor's own signing key is covered by the signature
  expect(takeRecovery(laptop, { ...real, sig: 'no signature' }, SEAL)).toBe(false)
  expect(takeRecovery(fresh, real, SEAL)).toBe(false)
  expect(laptop.own.recovery.length).toBe(1)
  expect(takeRecovery(laptop, real, SEAL)).toBe(true)
  expect(laptop.own.recovery.map((r) => r.pub)).toEqual([laptop.own.recovery[0]!.pub, real.pub])
  // the first announcement of a holder with one secret: there is nothing before it to sign under
  const one = device('one'); renew([one])
  expect(announce(one)).toBeUndefined()
})

test('a sealed copy opens only under the secret it was sealed to, and only for the commitment it names', () => {
  const [holder, laptop, stranger] = [device('holder'), device('laptop'), device('stranger')] as [Device, Device, Device]
  renew([holder]); couple(holder, laptop); renew([stranger])
  open(laptop, [], SEAL)
  share(laptop, stranger, false); share(laptop, holder, false)
  expect(holdsNextKey(stranger)).toBe(false)
  expect(holdsNextKey(device('knows of no relationship'))).toBe(false)
  expect(holdsNextKey(holder)).toBe(true)
  const s = holder.own.sealed[0]!
  // a copy sealed well, to the right key and for this commitment, with another key inside
  for (const broken of [seal(s.to, s.next, randomBytes(32)), { ...s, next: 'x' }, { ...s, box: s.box.slice(0, -2) + (s.box.endsWith('AA') ? 'BB' : 'AA') }, { ...s, eph: 'no key' }, { ...s, to: 'another' }, { ...s, box: '' }]) {
    holder.own.sealed = [broken]
    expect([broken, holdsNextKey(holder)]).toEqual([broken, false])
  }
})
