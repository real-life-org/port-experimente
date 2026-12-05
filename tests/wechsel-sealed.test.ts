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
// secret opened a relationship. The claim is about devices in their
// regular state (what they drew and what the personal group syncs), at
// whatever head they hold: none of them writes a continuation, honest or
// in foreign hands. And whenever the state reached the holder, the holder
// writes, and the counterpart follows it. A key read from memory is
// another matter (sealed-scenarios.ts).
test('in every order: no device in its regular state writes a continuation of a sealed relationship, and the holder does', { timeout: 60_000 }, () => {
  const events = ['the state reaches the holder', 'the holder changes the keys', 'the laptop tries', 'a sibling gets the state and tries', 'the secret is renewed and the laptop is told', 'the laptop is lost and tries'] as const
  let holderWroteInOrder = 0
  for (const order of orders([...events])) {
    const c = new Carrier(), [holder, laptop, sibling, b] = [device('holder'), device('laptop'), device('sibling'), device('b')] as [Device, Device, Device, Device]
    renew([holder]); couple(holder, laptop); couple(holder, sibling); renew([b])
    expect(open(laptop, [], SEAL)).toBe('sealed'); open(b, [], SEAL)
    laptop.peer.log = [...b.own.log]; b.peer.log = [...laptop.own.log]; laptop.own.owed = []; b.own.owed = []
    let ownerWrote = false
    const ownerWrites = (): void => {
      expect([order, 'the holder finds the key', holdsNextKey(holder)]).toEqual([order, 'the holder finds the key', true])
      expect([order, 'the holder writes', change(holder, SEAL, [])]).toEqual([order, 'the holder writes', true])
      ownerWrote = true
      send(holder, c, SEAL, 'message', 'from the owner'); for (let i = 0; i < 4; i++) for (const d of [b, holder]) receive(d, c, SEAL)
      // the devices take the owner's entry: from here on they try at the new head
      share(holder, laptop, false); share(holder, sibling, false)
    }
    const tries = (d: Device, e: string): void => { expect([order, e, change(d, SEAL, [])]).toEqual([order, e, false]) }
    for (const e of order) {
      if (e === 'the state reaches the holder') share(laptop, holder, false)
      if (e === 'the holder changes the keys' && holder.own.log.length > 0) { ownerWrites(); holderWroteInOrder++ }
      if (e === 'the laptop tries') tries(laptop, e)
      if (e === 'a sibling gets the state and tries') { share(laptop, sibling, false); tries(sibling, e) }
      if (e === 'the secret is renewed and the laptop is told') { renew([holder]); expect(takeRecovery(laptop, announce(holder), SEAL, sibling)).toBe(true) }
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

test('a recovery key is taken only if the one before signed it and an own device that is not removed tells it', () => {
  const [holder, laptop, sibling, other, fresh] = [device('holder'), device('laptop'), device('sibling'), device('other'), device('fresh')] as [Device, Device, Device, Device, Device]
  renew([holder]); couple(holder, laptop); renew([holder])
  renew([other]); renew([other])
  const [real] = announce(holder), [forged] = announce(other)
  if (!real || !forged) throw new Error('no announcement')
  const refused = (steps: Parameters<typeof takeRecovery>[1], from: Parameters<typeof takeRecovery>[3] = sibling): void => { expect(takeRecovery(laptop, steps, SEAL, from)).toBe(false); expect(laptop.own.recovery.length).toBe(1) }
  refused([forged])
  refused([{ ...real, sig: forged.sig }])
  refused([{ ...real, auth: forged.auth }])     // the successor's own signing key is covered by the signature
  refused([{ ...real, sig: 'no signature' }])
  refused([real], 'not an own device')
  laptop.own.removed.add('sibling'); refused([real]); laptop.own.removed.delete('sibling')
  expect(takeRecovery(fresh, [real], SEAL, sibling)).toBe(false)     // a device that was told no key takes none
  expect(takeRecovery(laptop, [real], SEAL, sibling)).toBe(true)
  expect(takeRecovery(laptop, [real], SEAL, sibling)).toBe(false)    // nothing new
  expect(laptop.own.recovery.map((r) => r.pub)).toEqual([laptop.own.recovery[0]!.pub, real.pub])
  expect(announce(device('holds no secret'))).toEqual([])
})

test('a device that missed several renewals walks them in order; a gap or a step out of order ends the walk', () => {
  const [holder, laptop, sibling] = [device('holder'), device('laptop'), device('sibling')] as [Device, Device, Device]
  renew([holder]); couple(holder, laptop)
  renew([holder]); renew([holder]); renew([holder])
  const steps = announce(holder)
  expect(steps.length).toBe(3)
  const fresh = (): Device => { const d = device('d'); d.own.recovery = [...laptop.own.recovery]; return d }
  let d = fresh(); expect(takeRecovery(d, [steps[1]!, steps[2]!], SEAL, sibling)).toBe(false); expect(d.own.recovery.length).toBe(1)          // the first step is missing
  d = fresh(); expect(takeRecovery(d, [steps[0]!, steps[2]!], SEAL, sibling)).toBe(true); expect(d.own.recovery.length).toBe(2)                // stops at the gap
  d = fresh(); expect(takeRecovery(d, [steps[2]!, steps[1]!, steps[0]!], SEAL, sibling)).toBe(false)                                          // out of order: nothing follows the held key first
  d = fresh(); expect(takeRecovery(d, steps, SEAL, sibling)).toBe(true); expect(d.own.recovery.map((r) => r.pub)).toEqual([laptop.own.recovery[0]!.pub, ...steps.map((s) => s.pub)])
  expect(takeRecovery(d, steps, SEAL, sibling)).toBe(false)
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
  // sealed well, to the right key and for this commitment: another key inside, or something that is no key
  const wrong = [seal(s.to, s.next, randomBytes(32)), seal(s.to, s.next, randomBytes(16)), seal(s.to, s.next, Buffer.alloc(0)), seal(s.to, s.next, randomBytes(64))]
  for (const broken of [...wrong, { ...s, next: 'x' }, { ...s, box: s.box.slice(0, -2) + (s.box.endsWith('AA') ? 'BB' : 'AA') }, { ...s, eph: 'no key' }, { ...s, to: 'another' }, { ...s, box: '' }]) {
    holder.own.sealed = [broken]
    expect([broken, holdsNextKey(holder), change(holder, SEAL, [])]).toEqual([broken, false, false])
  }
  // a broken copy beside the intact one, in either order, and a copy of the same box with other labels, do not hide it
  for (const list of [[wrong[0]!, s], [s, wrong[0]!], [{ ...s, next: 'x' }, s]]) { holder.own.sealed = list; expect(holdsNextKey(holder)).toBe(true) }
  const twice = device('synced twice'); twice.own.secrets = [...holder.own.secrets]
  const bad = device('bad'); share(laptop, bad, false); bad.own.sealed = [{ ...s, next: 'x' }]
  share(bad, twice, false); share(laptop, twice, false)
  expect(holdsNextKey(twice)).toBe(true)
})
