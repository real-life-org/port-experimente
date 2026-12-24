// Reads a week from the two logs, the sender's and the app's, and nothing else. For every message that is proven to
// have been stored: was it told of in the background, found only when the person took the messages in the app, is it
// still waiting, or can that not be said? A visit that contradicts the deposits proves nothing, and what depends on it
// is undetermined.
//
// The mediator's clock orders deposits and visits: it names its second in every visit, and before and after every
// deposit. The device adds the time since it started (`up`), which nobody can set. The clocks that can be set, the
// device's and the sender's, are not used. The entries are taken in the order in which they were written.
//
// What is not claimed: that a message was told of, and after how long, unless a visit since the same start of the device
// lies before the deposit, so that all visits in between show the mediator's clock running evenly; and that a message
// still waits, where a visit that takes messages did not come to its end.

export interface Entry { kind: string, [k: string]: any }
export interface Lines { entries: Entry[], unreadable: number }
export interface Week { trial: string, begun: number, hours: number, accounts: string[], plan: { n: number, at: number, account: number }[] }
export type Outcome = 'told' | 'opened' | 'waiting' | 'undetermined'
export interface Message { n: number, account: number, id: string, at: number, night: boolean, outcome: Outcome, why?: string, delayMs?: number, widthMs?: number }

/** A line that cannot be read is counted. The last one may be cut off while it is written and then is not. */
export function linesOf(text: string): Lines {
  const lines = text.split('\n'), last = lines.pop()!, entries: Entry[] = []
  let unreadable = 0
  for (const [i, l] of [...lines, last].entries()) {
    if (!l) continue
    try { const e = JSON.parse(l); if (typeof e?.kind !== 'string') throw new Error('no entry'); entries.push(e) } catch { if (i < lines.length) unreadable++ }
  }
  return { entries, unreadable }
}

/** The smallest value that at least the share `p` of all has reached; Infinity where so many never did. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null
  return [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * values.length) - 1)]!
}

interface Run { cause: string, end: string | null, stopped: string | null, entries: Entry[], start: Entry, told: Entry | null, visits: Entry[] }

const isNight = (at: number, zoneMin: number) => { const h = new Date(at + zoneMin * 60_000).getUTCHours(); return h >= 23 || h < 7 }

/** Throws unless the app's log holds this week, with the accounts the messages went to. */
export function belongs(week: Week, device: Entry[]): void {
  const mine = device.filter((e) => e.trial === week.trial)
  if (!week.trial || !mine.some((e) => e.kind === 'week-start')) throw new Error('the log of the app is not of this week')
  week.accounts.forEach((did, i) => { if (!mine.some((e) => e.kind === 'made' && e.account === i && e.did === did)) throw new Error(`account ${i} in the log of the app is not the one of this week`) })
}

/** What one visit says about time: the device's counter and the mediator's clock (ms) at the same moment, to within a second and the time the question took. */
const timed = (v: Entry) => [v.asked, v.answered, v.server].every((x) => typeof x === 'number')
const ahead = (v: Entry) => ({ low: v.server * 1000 - v.answered, high: (v.server + 1) * 1000 - v.asked })

/** Appends to the list under this key. */
const file = <K, V>(to: Map<K, V[]>, key: K, value: V) => { const l = to.get(key); if (l) l.push(value); else to.set(key, [value]) }
/** The first and the last second the mediator named; a week has more answers than a call can take arguments. */
const firstSecond = (visits: Entry[]) => visits.reduce((m, v) => Math.min(m, v.server), Infinity), lastSecond = (visits: Entry[]) => visits.reduce((m, v) => Math.max(m, v.server), -Infinity)

/** How many answers show that the mediator's clock was set: against the device's counter, each against all others since
 *  the same start of the device; and wherever it went back. */
function jumpsIn(boots: Entry[][], sent: Entry[]): number {
  const seconds = sent.flatMap((e) => [e.before, e.after]).filter((x) => typeof x === 'number')
  let times = seconds.filter((x, i) => x < seconds[i - 1]!).length
  boots.forEach((visits, i) => {
    if (i && firstSecond(visits) < lastSecond(boots[i - 1]!)) times++
    // two clocks may run apart by 200 ppm; the bounds carried on widen by that
    let low = -Infinity, high = Infinity
    for (const v of [...visits].sort((a, b) => a.asked - b.asked)) {
      const x = ahead(v), d = v.asked / 5_000
      if (x.low - d > high + 500 || x.high + d < low - 500) times++
      low = Math.max(low, x.low + d); high = Math.min(high, x.high - d)
    }
  })
  return times
}

export function judgeWeek(o: { week: Week, sent: Lines, device: Lines }) {
  belongs(o.week, o.device.entries)
  if (o.sent.entries.some((e) => e.trial !== o.week.trial)) throw new Error('the log of the sender is not of this week')
  const mine = o.device.entries.filter((e) => e.trial === o.week.trial), first = mine.find((e) => e.kind === 'week-start')!
  const by = new Map<string, Entry[]>()
  for (const e of mine) if (typeof e.run === 'string' && e.scene === 'week') file(by, e.run, e)
  const runs: Run[] = [...by.values()].flatMap((entries) => {
    const start = entries.find((e) => e.kind === 'start')
    return start ? [{ entries, start, cause: start.cause, end: entries.find((e) => e.kind === 'end')?.why ?? null, stopped: entries.find((e) => e.kind === 'stopped')?.why ?? null,
      told: entries.find((e) => e.kind === 'notified') ?? null, visits: entries.filter((e) => e.kind === 'visit') }] : []
  })

  const boots = new Map<number, Entry[]>()
  for (const v of runs.flatMap((r) => r.visits)) if (timed(v)) file(boots, v.boot, v)
  const jumps = jumpsIn([...boots.values()], o.sent.entries)
  /** The first second the mediator named since each start of the device. Only one before that of a deposit shows a look before it. */
  const since = new Map([...boots].map(([boot, visits]) => [boot, firstSecond(visits)]))
  // the hour of the day needs the mediator's clock only roughly
  const zones = runs.flatMap((r) => { const v = boots.get(r.start.boot)?.[0]; return v ? [{ at: r.start.up + (ahead(v).low + ahead(v).high) / 2, zoneMin: r.start.env?.zoneMin ?? 0, run: r }] : [] }), hour = new Map(zones.map((z) => [z.run, z]))
  const zone = (at: number) => (zones.filter((z) => z.at <= at).at(-1) ?? zones[0])?.zoneMin ?? 0

  /** The last moment, by the mediator's clock, at which this run can have taken a message; open where nothing says so. */
  const lastOf = (r: Run) => { const v = boots.get(r.start.boot)?.[0], e = r.entries.find((x) => x.kind === 'end'); return v && e ? e.up + ahead(v).high + 5_000 : Infinity }

  // each deposit lies between two seconds the mediator named; without a second one its end is open
  let latest = -Infinity
  const stored: (Message & { from: number, until: number })[] = [], maybe: { account: number, from: number }[] = []
  const answered = new Set(o.sent.entries.filter((e) => e.kind === 'stored' || e.kind === 'unproven').map((e) => e.n))
  for (const e of o.sent.entries) {
    if (e.kind === 'stored') stored.push({ n: e.n, account: e.account, id: e.id, at: e.before * 1000, night: isNight(e.before * 1000, zone(e.before * 1000)), outcome: 'undetermined', from: e.before * 1000, until: typeof e.after === 'number' ? (e.after + 1) * 1000 : Infinity })
    // an attempt without an answer is one that is not proven, also while the sender has not said so
    else if (e.kind === 'unproven' || (e.kind === 'trying' && !answered.has(e.n))) maybe.push({ account: e.account, from: latest })
    if (typeof e.before === 'number') latest = (e.after ?? e.before) * 1000
  }

  const contradictions: string[] = []
  o.week.accounts.forEach((_, account) => {
    const own = stored.filter((m) => m.account === account), gone = new Set<string>(), unsure = new Set<string>(), settled = new Set<string>()
    // a visit that takes messages, and wrote no end or broke off while it released them, may have taken any
    const visits = runs.flatMap((run) => {
      const mine = run.visits.filter((v) => v.account === account), taking = run.cause === 'opened' && !mine.length
      return [...mine.filter((v) => typeof v.count === 'number').map((v) => ({ run, v, open: v.step === 'release' })), ...(taking ? [{ run, v: null, open: true }] : [])]
    })
    const settle = (m: Message, outcome: Outcome, more: Partial<Message> = {}) => { if (!settled.has(m.id)) { settled.add(m.id); delete m.why; Object.assign(m, { outcome }, more) } }
    visits.forEach(({ run, v, open }, i) => {
      const doubt = () => { for (const m of own) if (!gone.has(m.id) && m.from <= lastOf(run)) unsure.add(m.id) }
      if (!v) return doubt()
      const waiting = own.filter((m) => !gone.has(m.id)), fresh = run.told?.fresh?.[String(account)]
      if (!timed(v)) {
        // which messages it counted cannot be said: any that may have been there by the next visit
        const next = visits.slice(i + 1).find((x) => x.v && timed(x.v)), until = next ? (next.v!.server + 1) * 1000 : Infinity
        for (const m of waiting) if (m.from < until) settle(m, 'undetermined', { why: 'the mediator named no time' })
      } else {
        // the count was made at most as long before the named second as the question took
        const sure = waiting.filter((m) => !unsure.has(m.id) && m.until <= v.server * 1000 - (v.answered - v.asked)), possible = waiting.filter((m) => m.from < (v.server + 1) * 1000)
        const extra = maybe.filter((m) => m.account === account && m.from < (v.server + 1) * 1000).length   // stored without proof: may count, need not
        if (v.count < sure.length || v.count > possible.length + extra) {
          contradictions.push(`account ${account}: ${v.count} waiting where the deposits say ${sure.length} to ${possible.length + extra}`)
          for (const m of possible) settle(m, 'undetermined', { why: 'a visit contradicts the deposits' })
        } else {
          // where the count is above what is sure, the ones stored first are the ones counted; with a deposit that is
          // not proven among them, only the sure ones are
          const seen = extra || waiting.some((m) => unsure.has(m.id)) ? sure : possible.slice(0, v.count)
          if (run.cause === 'job') for (const m of seen) {
            if (!(since.get(v.boot)! * 1000 < m.from)) settle(m, 'undetermined', { why: 'no look since the device started lies before the deposit' })
            // at most: from the first moment it can have been stored to the last at which the notification can have been there
            else if (run.told?.outcome === 'yes' && fresh === v.count) { const most = run.told.up + ahead(v).high - m.from; settle(m, 'told', { delayMs: most, widthMs: Math.min(most, ahead(v).high - ahead(v).low + m.until - m.from) }) }
            else if (run.told && run.told.outcome !== 'yes' && fresh === v.count) m.why = `seen, not told: ${run.told.why}`
            else if (run.end === null) m.why = 'seen, and the run ended before it could tell'
            else settle(m, 'undetermined', { why: 'seen, and nothing in the log says that it was told' })
          }
        }
      }
      for (const id of v.released ?? []) { gone.add(id); const m = own.find((x) => x.id === id); if (m) settle(m, 'opened') }
      if (open) doubt()
    })
    for (const m of own) if (!settled.has(m.id)) { if (unsure.has(m.id)) settle(m, 'undetermined', { why: 'taking the messages broke off: it may be gone' }); else settle(m, 'waiting', m.why ? { why: m.why } : {}) }
  })
  // what was stored before which visit rests on the mediator's clock alone
  const messages: Message[] = stored.map(({ from: _f, until: _u, ...m }) => { if (!jumps) return m; const { delayMs: _d, widthMs: _w, ...rest } = m; return { ...rest, outcome: 'undetermined', why: "the mediator's clock was set" } })

  const jobs = runs.filter((r) => r.cause === 'job'), opened = runs.filter((r) => r.cause === 'opened'), accounts = o.week.accounts.length
  const reached = (r: Run) => r.visits.filter((v) => v.outcome === 'yes').length
  // by the device's counter, so only within one start of the device
  const gaps = jobs.slice(1).flatMap((r, i) => { const a = jobs[i]!.start, b = r.start; return a.boot === b.boot ? [{ ms: b.up - a.up, night: isNight(hour.get(r)?.at ?? NaN, b.env?.zoneMin ?? 0) }] : [] })
  /** From the start of a run to its end, by the app's own counters; a counter that was set back in between gives nothing. */
  const used = (r: Run, k: string) => { const a = r.start.cost?.[k], b = r.entries.find((e) => e.kind === 'cost')?.cost?.[k]; return typeof a === 'number' && typeof b === 'number' && b >= a ? [b - a] : [] }
  /** Over the whole week, from one entry to the next; where the system set the counter back, that interval is missing. */
  const over = (k: string) => {
    const seen = runs.flatMap((r) => [r.start.cost?.[k], r.entries.find((e) => e.kind === 'cost')?.cost?.[k]]).filter((x) => typeof x === 'number')
    let sum = 0, back = 0
    for (let i = 1; i < seen.length; i++) { const step = seen[i]! - seen[i - 1]!; if (step >= 0) sum += step; else back++ }
    return { sum, back, known: seen.length > 1 }
  }
  let coveredMs = 0
  for (let i = mine.indexOf(first) + 1; i < mine.length; i++) if (mine[i]!.boot === mine[i - 1]!.boot) coveredMs += mine[i]!.up - mine[i - 1]!.up
  const system = mine.find((e) => e.kind === 'system')?.system ?? null
  return {
    system, messages, contradictions: [...new Set(contradictions)],
    lost: { device: o.device.unreadable, sender: o.sent.unreadable },
    sender: { planned: o.week.plan.length, stored: stored.length, unproven: maybe.length, missed: o.sent.entries.filter((e) => e.kind === 'missed').length, through: o.sent.entries.some((e) => e.kind === 'through') },
    jumps, coveredMs, widthMs: messages.reduce((m, x) => Math.max(m, x.widthMs ?? 0), 0),
    jobs: { runs: jobs.length, whole: jobs.filter((r) => reached(r) === accounts).length, part: jobs.filter((r) => reached(r) > 0 && reached(r) < accounts).length, none: jobs.filter((r) => reached(r) === 0).length,
      stopped: jobs.filter((r) => r.stopped).length, unended: jobs.filter((r) => r.end === null).length, gaps },
    opened: opened.length,
    exits: runs.flatMap((r) => r.entries.filter((e) => e.kind === 'exit').map((e) => ({ at: e.exitAt as number, reason: e.reason as number }))),
    boots: new Set(runs.map((r) => r.start.boot).filter((b) => b !== undefined)).size,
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
  say(`Covered: ${span(r.coveredMs)}, without the time across a restart of the device. Sender: ${r.sender.planned} planned, ${r.sender.stored} stored, ${r.sender.unproven} without proof, ${r.sender.missed} missed${r.sender.through ? '' : ', not through yet'}.`)
  if (r.lost.device || r.lost.sender) say(`NOT WHOLE: ${r.lost.device} lines of the app and ${r.lost.sender} of the sender cannot be read.`)
  say(r.jumps ? `The mediator's clock was set during the week (${r.jumps} answers do not fit): what became of the messages and how long it took cannot be said.` : "Times are by the mediator's clock. A delay is given as the longest it can have been" + (r.widthMs ? `; the shortest is up to ${(r.widthMs / 1000).toFixed(1)} s below.` : '.'))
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
