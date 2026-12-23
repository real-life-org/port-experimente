// The checks that hold the study honest. Each returns the problems it saw, in words; none of them judges how strong the
// linking is (that is the study's number), only that the machinery measures what it claims to.
//
// (a) the small examples come out exactly; (b) a deliberately leaking variant is linked nearly completely; (c) worlds
// in which all counts are equal land at the reference; (d) a mutant attacker that sees the truth and a mutant oracle
// that takes the attacker's guesses as the truth each turn a check red (tests/wecken-zaehlung-mutations.test.ts).
// Part 2: the counts of rights per contact, read by opening what the contact holds.
import { enumeratePoll, enumerateWake, peeking, posteriorWake, samplePoll, sampleWake, type Verdict } from './attack'
import { judge, type OracleMutation } from './oracle'
import { run, S, scenarios, type Count } from './rights'
import { pollKnowledge, wakeKnowledge, WAKE } from './study'
import { equalPollWorld, equalWakeWorld, wakeWorld, type Truth } from './world'

export type Mutation = 'peek' | OracleMutation

/** The attacker the checks use; the mutant `peek` is handed the truth. */
const attackerFor = (m: Mutation | undefined, honest: () => Verdict, truth: Truth, seed: number): Verdict => (m === 'peek' ? peeking(truth, seed) : honest())
const oracleMutation = (m: Mutation | undefined): OracleMutation | undefined => (m === 'trustAttacker' ? m : undefined)

/** (a) The worked examples of the reviews, by exact enumeration. */
export function checkExamples (): string[] {
  const out: string[] = []
  const wake: [number[], number[], number, number][] = [
    [[1, 1, 3, 3], [2, 6], 0, 1],
    [[1, 1, 3, 3], [4, 4], 0, 4],
    [[2, 2, 2, 2], [4, 4], 0, 6],
    [[1, 1, 4, 4], [2, 7], 0, 1],
    [[1, 1, 4, 4], [2, 7], 1, 5],
    [[1, 1, 4, 4], [1, 1], 0, 14],
  ]
  for (const [d, r, f, want] of wake) {
    const v = enumerateWake(d, r, f)
    if (v.consistent !== want || v.of !== 16) out.push(`wake ${d.join(',')} against ${r.join(',')} with ${f} unseen: ${v.consistent} of ${v.of}, want ${want} of 16`)
  }
  const poll: [number[], number][] = [[[7, 7, 11, 11], 1], [[7, 7, 7, 7], 3]]
  for (const [c, want] of poll) {
    const v = enumeratePoll(c, [2, 2])
    if (v.consistent !== want || v.of !== 3) out.push(`poll ${c.join(',')}: ${v.consistent} of ${v.of}, want ${want} of 3`)
  }
  // the one consistent grouping of 7,7,11,11 links exactly the equal pairs
  const v = enumeratePoll([7, 7, 11, 11], [2, 2])
  if (v.q[0 * 4 + 1] !== 1 || v.q[2 * 4 + 3] !== 1 || v.q[0 * 4 + 2] !== 0) out.push('poll 7,7,11,11: the grouping is not {7,7},{11,11}')
  return out
}

const SEEDS = [11, 12, 13, 14, 15, 16]

/** (b) Positive control: a token that names the relationship's handle. Every account that redeemed is pinned. */
export function checkLeak (m?: Mutation): string[] {
  const p = { ...WAKE, persons: 20, tag: 'handle' as const, humanShare: 1, supply: 1, rateMedian: 3 }
  let right = 0, wrong = 0, best = 0, ref = 0
  for (const seed of SEEDS) {
    const w = wakeWorld(p, seed), v = attackerFor(m, () => sampleWake(w.obs, wakeKnowledge(p), seed, 120, 40, 2), w.truth, seed), j = judge(v, w.truth, seed, oracleMutation(m))
    right += j.real.linkedRight / SEEDS.length; wrong += j.real.linkedWrong / SEEDS.length; best += j.real.best / SEEDS.length; ref += j.ref.best / SEEDS.length
  }
  const out: string[] = []
  if (right < 0.9) out.push(`leaking variant: only ${(100 * right).toFixed(0)} % of true pairs linked`)
  if (wrong > 0.02) out.push(`leaking variant: ${(100 * wrong).toFixed(0)} % of linked pairs wrong`)
  if (best - ref < 0.8) out.push(`leaking variant: forced choice ${(100 * best).toFixed(0)} % against ${(100 * ref).toFixed(0)} % reference`)
  return out
}

/** (c) All counts equal: the attacker must land at the reference, and must link nothing. */
export function checkEqual (m?: Mutation): string[] {
  const out: string[] = []
  const worlds: { name: string, judge: (seed: number) => ReturnType<typeof judge> }[] = [
    {
      name: 'wake',
      judge: (seed) => {
        const w = equalWakeWorld(10, 4, 5, 4, seed)
        const v = attackerFor(m, () => sampleWake(w.obs, { wakeChance: 0.4, extraPerWindow: 0.1 }, seed, 120, 40, 2), w.truth, seed)
        return judge(v, w.truth, seed, oracleMutation(m))
      },
    },
    {
      name: 'poll',
      judge: (seed) => {
        const w = equalPollWorld(10, 4, 200, seed)
        const v = attackerFor(m, () => samplePoll(w.obs, { skip: 0.02, accountsPerPerson: 4 }, seed, 80, 30, 2), w.truth, seed)
        return judge(v, w.truth, seed, oracleMutation(m))
      },
    },
  ]
  for (const x of worlds) {
    let best = 0, ref = 0, linked = 0
    for (const seed of SEEDS) {
      const j = x.judge(seed)
      best += j.real.best / SEEDS.length; ref += j.ref.best / SEEDS.length; linked += j.real.linkedRight / SEEDS.length
    }
    if (Math.abs(best - ref) > 0.1) out.push(`${x.name}, equal counts: forced choice ${(100 * best).toFixed(0)} % against ${(100 * ref).toFixed(0)} % reference`)
    if (linked > 0.01) out.push(`${x.name}, equal counts: ${(100 * linked).toFixed(0)} % of true pairs linked`)
  }
  return out
}

/** The wake sampler against the exact posterior of the same model, on small worlds with the default rates. */
export function checkSampler (): string[] {
  const out: string[] = []
  const p = { ...WAKE, persons: 3, accounts: { kind: 'fixed' as const, k: 3 }, foreign: 0 }
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = wakeWorld(p, seed), e = posteriorWake(w.obs, wakeKnowledge(p)), s = sampleWake(w.obs, wakeKnowledge(p), seed + 100)
    let d = 0
    for (let i = 0; i < e.q.length; i++) d = Math.max(d, Math.abs((e.q[i] as number) - (s.q[i] as number)))
    if (d > 0.08) out.push(`sampler, seed ${seed}: pair probability off the exact one by ${d.toFixed(2)}`)
  }
  return out
}

/** Part 2. Deterministic numbers keep parallel issue, resends and stale devices of the same relationship at the bound;
 *  random numbers and a merge of two relationships go over it; the contact sees no equal bytes. */
export function checkRights (): { problems: string[], det: Map<string, Count>, rnd: Map<string, Count> } {
  const det = new Map(scenarios('hmac').map((s) => [s.name, run(s)])), rnd = new Map(scenarios('random').map((s) => [s.name, run(s)]))
  const out: string[] = [], get = (m: Map<string, Count>, n: string): Count => m.get(n) as Count
  const at = (m: Map<string, Count>, n: string, want: number): void => { const c = get(m, n); if (c.maxValid !== want) out.push(`${n}: ${c.maxValid} distinct valid rights, want ${want}`) }
  at(det, 'one device, one day', S)
  at(det, 'two devices, same day', S)
  at(det, 'sent again', S)
  at(det, 'next day', 2 * S)
  at(det, 'stale device after a key renewal', S)
  for (const n of ['one device, one day', 'two devices, same day', 'sent again', 'next day', 'traffic every day, three weeks', 'stale device after a key renewal']) if (get(det, n).over > 0) out.push(`${n}: over the bound with deterministic numbers`)
  if (get(det, 'stale device after a key renewal').refused.generation !== S) out.push('stale device after a key renewal: the old generation is not refused')
  // counter-runs
  if (get(rnd, 'two devices, same day').over <= 0) out.push('random numbers, two devices: the supply does not grow')
  if (get(det, 'two encounters, merged').over <= 0) out.push('merge without a shared b: the supply stays within the bound')
  // the contact cannot tell a resend from new rights
  const again = get(det, 'sent again')
  if (again.equalBytes || again.maxHeldBytes !== 2 * S) out.push(`sent again: the contact holds ${again.maxHeldBytes} distinct byte strings${again.equalBytes ? ', some equal' : ''}, want ${2 * S} all different`)
  return { problems: out, det, rnd }
}
