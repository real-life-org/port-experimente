// Reads a week from the two logs, the sender's and the app's, and nothing else. For every message that is proven to
// have been stored: was it told of in the background, found only when the app was opened, is it still waiting, or can
// that not be said? A visit that contradicts the deposits proves nothing, and what depends on it is undetermined.

export interface Entry { kind: string, [k: string]: any }
export interface Lines { entries: Entry[], unreadable: number }
export interface Week { begun: number, hours: number, accounts: string[], plan: { n: number, at: number, account: number }[] }
export type Outcome = 'told' | 'opened' | 'waiting' | 'undetermined'
export interface Message { n: number, account: number, id: string, at: number, night: boolean, outcome: Outcome, why?: string, delayMs?: number }

/** A line that cannot be read is counted. The last one may be cut off while it is written and then is not. */
export function linesOf(text: string): Lines {
  const lines = text.split('\n'), last = lines.pop()!, entries: Entry[] = []
  let unreadable = 0
  for (const l of last ? [...lines, last] : lines) {
    if (!l) continue
    try { const e = JSON.parse(l); if (typeof e?.kind !== 'string') throw new Error('no entry'); entries.push(e) } catch { if (l !== last) unreadable++ }
  }
  return { entries, unreadable }
}

/** The smallest value that at least the share `p` of all has reached; Infinity where so many never did. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null
  return [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * values.length) - 1)]!
}

interface Visit { run: Run, asked: number, answered: number, count: number, released: string[], whole: boolean }
interface Run { id: string, cause: string, at: number, end: string | null, stopped: string | null, entries: Entry[], start: Entry, told: Entry | null, visits: Entry[] }

const isNight = (at: number, zoneMin: number) => { const h = new Date(at + zoneMin * 60_000).getUTCHours(); return h >= 23 || h < 7 }

export function judgeWeek(o: { week: Week, sent: Lines, device: Lines }) {
  const all = o.device.entries, first = all.map((e) => e.kind).lastIndexOf('week-start'), mine = first < 0 ? [] : all.slice(first)
  const by = new Map<string, Entry[]>()
  for (const e of mine) if (typeof e.run === 'string' && e.scene === 'week') by.set(e.run, [...(by.get(e.run) ?? []), e])
  const runs: Run[] = [...by].flatMap(([id, entries]) => {
    const start = entries.find((e) => e.kind === 'start')
    return start ? [{ id, entries, start, cause: start.cause, at: start.at, end: entries.find((e) => e.kind === 'end')?.why ?? null, stopped: entries.find((e) => e.kind === 'stopped')?.why ?? null,
      told: entries.find((e) => e.kind === 'notified') ?? null, visits: entries.filter((e) => e.kind === 'visit') }] : []
  })

  // The device's clock against the mediator's: the mediator names its second between question and answer.
  const offsets = runs.flatMap((r) => r.visits).filter((v) => typeof v.server === 'number' && typeof v.asked === 'number').map((v) => ({ low: v.asked - (v.server + 1) * 1000, high: v.answered - v.server * 1000 }))
  const middle = percentile(offsets.map((x) => (x.low + x.high) / 2), 0.5) ?? 0
  // half a second either side is the grain of the mediator's clock; what lies beyond shows that a clock was set or drifts
  const spread = offsets.reduce((m, x) => Math.max(m, x.low - middle, middle - x.high), 0)
  const slack = 1_000 + Math.max(0, spread)

  const zone = (at: number) => { let z = 0; for (const r of runs) { if (r.at > at && r !== runs[0]) break; z = r.start.env?.zoneMin ?? z } return z }
  const stored = o.sent.entries.filter((e) => e.kind === 'stored'), unproven = o.sent.entries.filter((e) => e.kind === 'unproven')
  const messages: Message[] = stored.map((e) => { const at = e.to + middle; return { n: e.n, account: e.account, id: e.id, at, night: isNight(at, zone(at)), outcome: 'undetermined' as Outcome } })

  const contradictions: string[] = []
  o.week.accounts.forEach((_, account) => {
    const own = messages.filter((m) => m.account === account).sort((a, b) => a.at - b.at), from = new Map(stored.filter((e) => e.account === account).map((e) => [e.id, e.from + middle]))
    const maybe = unproven.filter((e) => e.account === account).map((e) => e.from + middle)
    const visits: Visit[] = runs.flatMap((run) => run.visits.filter((v) => v.account === account && typeof v.count === 'number').map((v) => ({ run, asked: v.asked, answered: v.answered, count: v.count, released: v.released ?? [], whole: v.outcome === 'yes' }))).sort((a, b) => a.asked - b.asked)
    const gone = new Set<string>(), settled = new Set<string>()
    const settle = (m: Message, outcome: Outcome, more: Partial<Message> = {}) => { if (!settled.has(m.id)) { settled.add(m.id); Object.assign(m, { outcome }, more) } }
    for (const v of visits) {
      const waiting = own.filter((m) => !gone.has(m.id))
      const sure = waiting.filter((m) => m.at + slack <= v.asked), possible = waiting.filter((m) => from.get(m.id)! - slack <= v.answered)
      const extra = maybe.filter((t) => t - slack <= v.answered).length   // stored without proof: may count, need not
      if (v.count < sure.length || v.count > possible.length + extra) {
        contradictions.push(`account ${account}: ${v.count} waiting where the deposits say ${sure.length} to ${possible.length + extra}`)
        for (const m of possible) settle(m, 'undetermined', { why: 'a visit contradicts the deposits' })
      } else {
        // where the count is above what is sure, the ones stored first are the ones counted; with a deposit that is
        // not proven among them, only the sure ones are
        const seen = extra ? sure : possible.slice(0, v.count), fresh = v.run.told?.fresh?.[String(account)]
        if (v.run.cause === 'job') for (const m of seen) {
          if (v.run.told?.outcome === 'yes' && fresh === v.count) settle(m, 'told', { delayMs: Math.max(0, v.run.told.postedAt - m.at) })
          else if (v.run.told && v.run.told.outcome !== 'yes' && fresh === v.count) m.why = `seen, not told: ${v.run.told.why}`
          else if (v.run.end === null) m.why = 'seen, and the run ended before it could tell'
          else settle(m, 'undetermined', { why: 'seen, and nothing in the log says that it was told' })
        }
      }
      for (const id of v.released) { gone.add(id); const m = own.find((x) => x.id === id); if (m) settle(m, 'opened') }
    }
    for (const m of own) if (!settled.has(m.id)) settle(m, 'waiting', m.why ? { why: m.why } : {})
  })

  const jobs = runs.filter((r) => r.cause === 'job'), opened = runs.filter((r) => r.cause === 'opened'), accounts = o.week.accounts.length
  const reached = (r: Run) => r.visits.filter((v) => v.outcome === 'yes').length
  const gaps = jobs.slice(1).map((r, i) => ({ ms: r.at - jobs[i]!.at, night: isNight(r.at, r.start.env?.zoneMin ?? 0) }))
  /** From the start of a run to its end, by the app's own counters; a counter that was set back in between gives nothing. */
  const used = (r: Run, k: string) => { const a = r.start.cost?.[k], b = r.entries.find((e) => e.kind === 'cost')?.cost?.[k]; return typeof a === 'number' && typeof b === 'number' && b >= a ? [b - a] : [] }
  /** Over the whole week, from one entry to the next; where the system set the counter back, that interval is missing. */
  const over = (k: string) => {
    const seen = runs.flatMap((r) => [r.start.cost?.[k], r.entries.find((e) => e.kind === 'cost')?.cost?.[k]]).filter((x) => typeof x === 'number')
    let sum = 0, back = 0
    for (let i = 1; i < seen.length; i++) { const step = seen[i]! - seen[i - 1]!; if (step >= 0) sum += step; else back++ }
    return { sum, back, known: seen.length > 1 }
  }
  const lastEntry = mine.at(-1)?.at ?? null, system = all.slice(0, Math.max(first, 0)).filter((e) => e.kind === 'system').at(-1)?.system ?? null
  return {
    system, messages, contradictions: [...new Set(contradictions)],
    lost: { device: o.device.unreadable, sender: o.sent.unreadable },
    sender: { planned: o.week.plan.length, stored: stored.length, unproven: unproven.length, missed: o.sent.entries.filter((e) => e.kind === 'missed').length, through: o.sent.entries.some((e) => e.kind === 'through') },
    clock: { offsetMs: middle, spreadMs: spread, readings: offsets.length },
    started: first >= 0, coveredMs: first < 0 || lastEntry === null ? 0 : lastEntry - mine[0]!.at,
    jobs: { runs: jobs.length, whole: jobs.filter((r) => reached(r) === accounts).length, part: jobs.filter((r) => reached(r) > 0 && reached(r) < accounts).length, none: jobs.filter((r) => reached(r) === 0).length,
      stopped: jobs.filter((r) => r.stopped).length, unended: jobs.filter((r) => r.end === null).length, gaps },
    opened: opened.length,
    exits: runs.flatMap((r) => r.entries.filter((e) => e.kind === 'exit').map((e) => ({ at: e.exitAt as number, reason: e.reason as number }))),
    boots: new Set(runs.map((r) => r.start.env?.boot).filter((b) => b !== undefined)).size,
    // the system counts bytes with a delay of seconds, so they are taken over the whole time and not for one run
    cost: { rx: over('rx'), tx: over('tx'), cpuMs: jobs.flatMap((r) => used(r, 'cpuMs')), ms: jobs.flatMap((r) => { const e = r.entries.find((x) => x.kind === 'end'); return e ? [e.up - r.start.up] : [] }), cpu: over('cpuMams'), wifi: over('wifiMams'), mobile: over('mobileMams') },
  }
}
export type Judged = ReturnType<typeof judgeWeek>

const span = (ms: number | null) => (ms === null ? '-' : ms === Infinity ? 'not reached' : ms < 90_000 ? `${Math.round(ms / 1000)} s` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} min` : `${(ms / 3_600_000).toFixed(1)} h`)
const LIMITS = [5, 15, 30, 60, 360]

/** The share of `of` that was told within each limit. What was opened first or still waits stays in the denominator. */
export const within = (of: Message[]) => LIMITS.map((min) => ({ min, told: of.filter((m) => m.outcome === 'told' && m.delayMs! <= min * 60_000).length }))
export const delays = (of: Message[]) => of.filter((m) => m.outcome !== 'undetermined').map((m) => (m.outcome === 'told' ? m.delayMs! : Infinity))

export function reportOf(r: Judged): string {
  const out: string[] = [], y = r.system, say = (s = '') => out.push(s)
  if (y) say(`On this system only: Android ${y.android} (API ${y.sdk}), ${y.flavor}, ${y.build}, WebView ${y.webview}${y.emulator ? ', an emulator' : ''}`)
  if (!r.started) say('The app has no entry that the week started: nothing can be said about it.')
  say(`Covered: ${span(r.coveredMs)}. Sender: ${r.sender.planned} planned, ${r.sender.stored} stored, ${r.sender.unproven} without proof, ${r.sender.missed} missed${r.sender.through ? '' : ', not through yet'}.`)
  if (r.lost.device || r.lost.sender) say(`NOT WHOLE: ${r.lost.device} lines of the app and ${r.lost.sender} of the sender cannot be read.`)
  say(`Clocks: the device is ${(r.clock.offsetMs / 1000).toFixed(1)} s off the mediator (${r.clock.readings} readings, up to ${(r.clock.spreadMs / 1000).toFixed(1)} s away from that).`)
  for (const [title, of] of [['All messages', r.messages], ['Stored at night, 23 to 7', r.messages.filter((m) => m.night)], ['Stored by day', r.messages.filter((m) => !m.night)]] as const) {
    const n = (k: Outcome) => of.filter((m) => m.outcome === k).length, base = of.length - n('undetermined'), d = delays(of)
    say(`\n${title}: ${of.length}. Told in the background ${n('told')}, found when the app was opened ${n('opened')}, still waiting ${n('waiting')}, undetermined ${n('undetermined')}.`)
    if (base) say(`  until told: median ${span(percentile(d, 0.5))}, 95th percentile ${span(percentile(d, 0.95))}; within ${within(of).map((w) => `${w.min} min ${w.told}/${base}`).join(', ')}`)
  }
  for (const why of new Set(r.messages.flatMap((m) => (m.why ? [m.why] : [])))) say(`  ${r.messages.filter((m) => m.why === why).length} x ${why}`)
  for (const c of r.contradictions.slice(0, 5)) say(`  contradiction: ${c}`)
  const g = (night: boolean) => { const ms = r.jobs.gaps.filter((x) => x.night === night).map((x) => x.ms); return `median ${span(percentile(ms, 0.5))}, longest ${span(percentile(ms, 1))}` }
  say(`\nLooks by the job: ${r.jobs.runs}. All accounts ${r.jobs.whole}, a part ${r.jobs.part}, none ${r.jobs.none}; stopped by the system ${r.jobs.stopped}, without an end ${r.jobs.unended}.`)
  say(`  from one to the next: by day ${g(false)}; at night ${g(true)}`)
  say(`Opened: ${r.opened}. Device starts seen: ${r.boots}. Ends of the app's process: ${r.exits.length}${r.exits.length ? ` (reasons ${[...new Set(r.exits.map((e) => e.reason))].join(', ')})` : ''}.`)
  const all = r.jobs.runs + r.opened, kb = (x: { sum: number, known: boolean }) => (x.known && all > 1 ? `${(x.sum / all / 1000).toFixed(1)} kB` : '-')
  say(`One look by the job, median: ${span(percentile(r.cost.ms, 0.5))}, processor time of the app's own process ${percentile(r.cost.cpuMs, 0.5) ?? '-'} ms. Looks and openings together, on average: received ${kb(r.cost.rx)}, sent ${kb(r.cost.tx)} each.`)
  // on an emulator, and where the system estimates nothing, the counters stay at 0: that is no measurement of nothing
  const mah = (x: { sum: number, back: number, known: boolean }) => (x.known && x.sum > 0 ? `${(x.sum / 3_600_000).toFixed(2)} mAh${x.back ? ` (set back ${x.back} times)` : ''}` : 'not given')
  say(`Charge used by the app while on battery, as the system estimates it: processor ${mah(r.cost.cpu)}, Wi-Fi ${mah(r.cost.wifi)}, mobile ${mah(r.cost.mobile)}.`)
  return out.join('\n')
}
