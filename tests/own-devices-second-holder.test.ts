// own-devices, a second holder over the same seed: what it gives out by
// itself, measured against the published library and held as data
// (own-devices/SECOND-HOLDER.md). The statements below are read from the
// measurement, not from the stored file.
import { readFileSync, writeFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { measure, type Measured } from '../src/lab/own-devices/second-holder'

const stored: Measured = JSON.parse(readFileSync(new URL('../src/lab/own-devices/second-holder.expected.json', import.meta.url), 'utf8'))
let got: Measured = {}
// `OWN_DEVICES_WRITE=1` writes the measurement to the stored file (run under vitest, as it is checked)
beforeAll(async () => {
  got = await measure()
  if (process.env.OWN_DEVICES_WRITE) writeFileSync(new URL('../src/lab/own-devices/second-holder.expected.json', import.meta.url), JSON.stringify(got, null, 2) + '\n')
}, 300_000)
const all = <T>(f: (name: string, m: Measured[string]) => T[]): T[] => [...new Set(Object.entries(got).flatMap(([name, m]) => f(name, m)))].sort()

describe('a second holder over the same seed', () => {
  test('the measurement is the stored one, field by field', () => {
    expect(Object.keys(got)).toEqual(Object.keys(stored))
    for (const [name, m] of Object.entries(got)) {
      const want = stored[name]!
      for (const mode of ['one', 'alone', 'both'] as const) for (const key of new Set([...Object.keys(m[mode]), ...Object.keys(want[mode])])) expect([name, mode, key, m[mode][key]]).toEqual([name, mode, key, want[mode][key]])
      expect([name, m.laptop, m.friendDiffers, m.devicesDiffer, m.open]).toEqual([name, want.laptop, want.friendDiffers, want.devicesDiffer, want.open])
    }
  })
  test('there are scenarios with the phone at rest and with something open on it', () => {
    expect([Object.values(got).filter((m) => !m.open).length, Object.values(got).filter((m) => m.open).length]).toEqual([7, 8])
  })
  test('the laptop alone, the phone off: nothing is refused anywhere, and the friend ends as with one device', () => {
    expect(all((name, m) => (m.alone.refused !== 'nothing' || m.alone['refused in the 5 days after'] !== 'nothing' || m.friendDiffers.alone ? [name] : []))).toEqual([])
  })
  test('both running: the friend ends as with one device in every scenario', () => {
    expect(all((name, m) => (m.friendDiffers.both ? [name] : []))).toEqual([])
  })
  test('both running: the only document of the phone the laptop sends again, byte for byte, is an acknowledgement', () => {
    expect(all((_n, m) => m.laptop.both.same)).toEqual(['delivery-ack/0.1'])
  })
  test('both running: of the laptop\'s own documents the friend refuses six kinds, each as a second one for a cause it has decided', () => {
    const refused: Record<string, string> = {}
    for (const m of Object.values(got)) Object.assign(refused, m.laptop.both.refusedByFriend)
    expect(refused).toEqual({
      'anchor-mapping/0.3': 'validation-failed RLTP-TRU-6270', 'continuity-probe/0.1': 'validation-failed RLTP-TRU-6700', 'group-star/0.1': 'validation-failed RLTP-TRU-5150',
      'membership-prelude-reply/0.1': 'validation-failed RLTP-MT-3965', 'star/0.2': 'validation-failed RLTP-TRU-5150', 'x-access-page/0.1': 'validation-failed',
    })
  })
  test('both running: the friend takes four kinds of the laptop\'s own documents: an acknowledgement, a profile, an invitation and a welcome', () => {
    const refused = new Set(all((_n, m) => Object.keys(m.laptop.both.refusedByFriend)))
    expect(all((_n, m) => m.laptop.both.own).filter((t) => !refused.has(t))).toEqual(['delivery-ack/0.1', 'membership-invite/0.2', 'profile/0.1', 'x-membership-welcome/0.1'])
  })
  test('both running: what the friend refused the laptop sends again, day after day', () => {
    expect(all((_n, m) => m.laptop.both.repeated)).toEqual(['anchor-mapping/0.3', 'group-star/0.1', 'membership-prelude-reply/0.1', 'star/0.2', 'x-access-page/0.1'])
    for (const m of Object.values(got)) for (const t of m.laptop.both.repeated) expect(Object.keys(m.laptop.both.refusedByFriend)).toContain(t)
  })
  test('both running: a device refuses the friend\'s answer to its sister\'s document, the phone as well as the laptop', () => {
    expect(all((_n, m) => m.laptop.both.refusedOfFriend)).toEqual(['laptop delivery-ack/0.1', 'laptop membership-accept/0.2', 'laptop x-access-page/0.1', 'laptop x-access-sync/0.1', 'laptop x-membership-welcome/0.1', 'phone delivery-ack/0.1', 'phone membership-accept/0.2'])
  })
  test('both running: after the person accepted or confirmed on the phone, the laptop does not show what the phone shows', () => {
    expect(all((name, m) => (m.devicesDiffer ? [name] : []))).toEqual([
      'a card shown; a stranger scans it; the person confirms on one device',
      'an invitation of the friend waits for the person; the person accepts on one device',
      'at rest; the friend invites into a group; the person accepts on one device',
    ])
  })
})
