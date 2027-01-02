// What the local test mediator has stored, read from its Redis. REDIS: the command that reaches it, for instance
// "docker exec mediator-test-mux-redis redis-cli". Identifiers are compared here and never written down.
import { execFileSync } from 'node:child_process'
import { sha256 } from './wire.ts'

const ALL = `local out = {} for _, k in ipairs(redis.call('KEYS', '*')) do local t = redis.call('TYPE', k).ok
  local v = t == 'string' and redis.call('GET', k) or t == 'hash' and redis.call('HGETALL', k) or t == 'list' and redis.call('LRANGE', k, 0, -1)
    or t == 'set' and redis.call('SMEMBERS', k) or t == 'zset' and redis.call('ZRANGE', k, 0, -1) or t == 'stream' and redis.call('XRANGE', k, '-', '+') or ''
  out[#out + 1] = k .. ' ' .. (type(v) == 'table' and cjson.encode(v) or v) end return cjson.encode(out)`
const redis = (...args) => { const [bin, ...pre] = process.env.REDIS.split(' '); return execFileSync(bin, [...pre, '--raw', ...args], { encoding: 'utf8', timeout: 20_000, maxBuffer: 1 << 28 }).replace(/\n$/, '') }

/** When a stored message expires (s), and whether the mediator notes that it was handed over. */
export async function kept(id, did) {
  const [expires, handed] = redis('HMGET', `MSG:META:${id}:${await sha256(did)}`, 'EXPIRES_AT', 'FIRST_DELIVERED_AT').split('\n')
  return { expires: /^\d+$/.test(expires) ? Number(expires) : null, handed: !!handed }
}

/** What names every account, or all that happened in one second, and so joins no two of them: the list of known DIDs, the
 *  mediator's own queue of what it sent, and the messages that expire in the same second. */
const REGISTER = (mediator) => new RegExp(`^(KNOWN_DIDS|(PEER_Q|SEND_Q):${mediator}|MSG_EXPIRY:\\d+)$`)

/** `sides`: per account its DID and that of its key. How many records name each side alone, and what the two sides share:
 *  identifiers (DIDs, hashes, UUIDs) that stand on both, and records that name both and are no register. `registers`:
 *  which of those there were, and how many of each. */
export async function apart(sides, mediatorDid, all = JSON.parse(redis('EVAL', ALL, '0'))) {
  const names = async (dids) => (await Promise.all(dids.map(async (d) => [d, await sha256(d)]))).flat(), mediator = await names([mediatorDid]), register = REGISTER(mediator[1])
  const [a, b] = await Promise.all(sides.map(names)), has = (r, n) => n.some((x) => r.includes(x)), key = (r) => r.split(' ')[0]
  const ids = (r) => r.match(/did:[\w:.%-]+|\b[0-9a-f]{64}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g) ?? []
  const both = all.filter((r) => has(r, a) && has(r, b)), ra = all.filter((r) => has(r, a) && !both.includes(r)), rb = all.filter((r) => has(r, b) && !both.includes(r)), there = new Set(rb.flatMap(ids))
  const shared = new Set(ra.flatMap(ids).filter((x) => there.has(x) && !mediator.includes(x)))
  return { records: [ra.length, rb.length], shared: shared.size + both.filter((r) => !register.test(key(r))).length, registers: both.map(key).filter((k) => register.test(k)).map((k) => k.split(':')[0]).reduce((n, k) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {}) }
}
