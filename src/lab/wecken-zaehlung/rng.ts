// A seeded random source and the few distributions the generator needs. Nothing here knows about worlds.

export interface Rng {
  /** uniform in [0, 1) */
  next: () => number
}

/** sfc32 seeded through splitmix32: small, fast, and the same numbers on every Node */
export function rng (seed: number): Rng {
  let s = seed >>> 0
  const mix = (): number => {
    s = (s + 0x9e3779b9) >>> 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0
    return (z ^ (z >>> 16)) >>> 0
  }
  let a = mix(), b = mix(), c = mix(), d = mix()
  const next = (): number => {
    const t = (((a + b) >>> 0) + d) >>> 0
    d = (d + 1) >>> 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) >>> 0
    c = ((c << 21) | (c >>> 11)) >>> 0
    c = (c + t) >>> 0
    return t / 4294967296
  }
  for (let i = 0; i < 12; i++) next()
  return { next }
}

export const int = (r: Rng, n: number): number => Math.floor(r.next() * n)

export function normal (r: Rng): number {
  const u = 1 - r.next(), v = r.next()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export const lognormal = (r: Rng, median: number, sigma: number): number => median * Math.exp(sigma * normal(r))

export function poisson (r: Rng, lambda: number): number {
  if (lambda <= 0) return 0
  if (lambda < 40) {
    const l = Math.exp(-lambda)
    let k = 0, p = 1
    do { k++; p *= r.next() } while (p > l)
    return k - 1
  }
  return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal(r)))
}

export function binomial (r: Rng, n: number, p: number): number {
  if (n <= 0 || p <= 0) return 0
  if (p >= 1) return n
  if (n <= 300) {
    let k = 0
    for (let i = 0; i < n; i++) if (r.next() < p) k++
    return k
  }
  const m = n * p, sd = Math.sqrt(n * p * (1 - p))
  return Math.min(n, Math.max(0, Math.round(m + sd * normal(r))))
}

/** Fisher-Yates, in place, returns the array */
export function shuffle<T> (r: Rng, xs: T[]): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = int(r, i + 1), t = xs[i] as T
    xs[i] = xs[j] as T
    xs[j] = t
  }
  return xs
}

const LOG_FACT: number[] = [0]
export function logFact (n: number): number {
  for (let i = LOG_FACT.length; i <= n; i++) LOG_FACT[i] = (LOG_FACT[i - 1] as number) + Math.log(i)
  return LOG_FACT[n] as number
}

/** The largest and smallest value, by a loop: spreading a large array into Math.max throws RangeError. -Infinity and
 *  Infinity for an empty list. */
export function maxOf (xs: ArrayLike<number>): number { let m = -Infinity; for (let i = 0; i < xs.length; i++) if ((xs[i] as number) > m) m = xs[i] as number; return m }
export function minOf (xs: ArrayLike<number>): number { let m = Infinity; for (let i = 0; i < xs.length; i++) if ((xs[i] as number) < m) m = xs[i] as number; return m }
