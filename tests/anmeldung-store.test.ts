import { afterAll, expect, test } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { LoginStoreError, type LoginStore } from 'rltp-login/login-service'
import { loginStoreContract } from 'rltp-login/testing'
import { sqliteLoginStore, type SqliteLoginStore } from '../src/lab/anmeldung/store-sqlite'

// The SQLite store of the demo's login service (src/lab/anmeldung/store-sqlite.ts): held to the library's
// contract of a `LoginStore` on connections of their own to one file, and beyond it against the database
// itself: a lock another connection holds, and a commit that ends in each of the three ways.

const dir = mkdtempSync(join(tmpdir(), 'anmeldung-store-'))
const opened: SqliteLoginStore[] = []
afterAll(() => { for (const s of opened) { try { s.close() } catch { /* closed in the test */ } } rmSync(dir, { recursive: true, force: true }) })
let n = 0
const file = (): string => join(dir, `store-${++n}.sqlite`)
const open = (path: string, o: Parameters<typeof sqliteLoginStore>[1] = {}): SqliteLoginStore => { const s = sqliteLoginStore(path, o); opened.push(s); return s }
const codeOf = async (p: Promise<unknown>): Promise<unknown> => p.then(() => 'resolved', (e: unknown) => (e instanceof LoginStoreError ? e.code : e))

// the contract, each run on a file of its own; `fail` makes the next commit on the stock end as said
loginStoreContract(() => {
  const path = file()
  let next: 'failed' | 'unknown-written' | 'unknown-lost' | undefined
  const fault = () => { const f = next; next = undefined; return f }
  return { connect: (): LoginStore => open(path, { fault }), fail: (how) => { next = how } }
}, { test: (name, fn) => test(`contract: ${name}`, fn), assert: { equal: (a, b, m) => expect(a, m).toBe(b), ok: (v, m) => expect(v, m).toBeTruthy() } })

test('rows outlive the connection that wrote them; a second connection sees what the first committed', async () => {
  const path = file()
  const a = open(path)
  await a.transact(['k/1', 'k/2'], () => ({ 'k/1': { n: 1 }, 'k/2': [1, 'zwei', null] }))
  a.close()
  const b = open(path), c = open(path)
  expect(await b.read('k/1')).toEqual({ n: 1 })
  expect(await c.read('k/2')).toEqual([1, 'zwei', null])
  expect(await c.read('k/3')).toBeUndefined()
  await b.transact(['k/1'], (rows) => ({ 'k/1': { n: (rows.get('k/1') as { n: number }).n + 1 } }))
  expect(await c.read('k/1')).toEqual({ n: 2 })
  await c.transact(['k/1', 'k/2'], () => ({ 'k/1': null }))
  expect(await b.read('k/1')).toBeUndefined()
  expect(await b.read('k/2')).toEqual([1, 'zwei', null])
})

test('while another connection holds the write lock a transaction ends failed, its change never runs, and nothing is written', async () => {
  const path = file()
  const store = open(path, { busyMs: 50 })
  await store.transact(['k'], () => ({ k: 'before' }))
  const other = new DatabaseSync(path)
  other.exec('BEGIN IMMEDIATE')
  let ran = 0
  expect(await codeOf(store.transact(['k'], () => { ran++; return { k: 'during' } }))).toBe('failed')
  expect(await codeOf(store.sweep('k', 1))).toBe('failed')
  expect(ran).toBe(0)
  other.exec('COMMIT')
  // the lock is free: the same transaction goes through, reading the row afresh
  await store.transact(['k'], (rows) => ({ k: `${String(rows.get('k'))} then after` }))
  expect(await store.read('k')).toBe('before then after')
  other.close()
})

test('a commit that ends in each way, seen from a second connection: failed and unknown-lost wrote nothing, unknown-written wrote', async () => {
  const path = file()
  let next: 'failed' | 'unknown-written' | 'unknown-lost' | undefined
  const store = open(path, { fault: () => { const f = next; next = undefined; return f } })
  const witness = open(path)
  await store.transact(['k'], () => ({ k: 0 }))
  next = 'failed'
  expect(await codeOf(store.transact(['k'], () => ({ k: 1 })))).toBe('failed')
  expect(await witness.read('k')).toBe(0)
  next = 'unknown-lost'
  expect(await codeOf(store.transact(['k'], () => ({ k: 2 })))).toBe('unknown')
  expect(await witness.read('k')).toBe(0)
  next = 'unknown-written'
  expect(await codeOf(store.transact(['k'], () => ({ k: 3 })))).toBe('unknown')
  expect(await witness.read('k')).toBe(3)
  // the connection is good for the next transaction after each of them
  await store.transact(['k'], (rows) => ({ k: (rows.get('k') as number) + 1 }))
  expect(await witness.read('k')).toBe(4)
})

test('a rollback that fails: the end is unknown, the connection is given up, and nothing uncommitted is ever read', async () => {
  const path = file()
  let next: 'rollback-fails' | undefined
  const store = open(path, { fault: () => { const f = next; next = undefined; return f } })
  const witness = open(path, { busyMs: 50 })
  await store.transact(['k'], () => ({ k: 'committed' }))
  next = 'rollback-fails'
  expect(await codeOf(store.transact(['k', 'new'], () => ({ k: 'never committed', new: 1 })))).toBe('unknown')
  // the same store: what it reads is what is committed, not what its transaction had written
  expect([await store.read('k'), await store.read('new')]).toEqual(['committed', undefined])
  // the lock went with the connection: another connection writes, and the store goes on
  await witness.transact(['k'], (rows) => ({ k: `${String(rows.get('k'))}, then the witness` }))
  await store.transact(['k'], (rows) => ({ k: `${String(rows.get('k'))}, then the store` }))
  expect(await witness.read('k')).toBe('committed, then the witness, then the store')
  // a store that was closed takes nothing
  store.close()
  expect(await codeOf(store.transact(['k'], () => ({ k: 1 })))).toBe('failed')
  await expect(store.read('k')).rejects.toThrow()
})

test('every key a caller may name is a row of its own, also text that is no well-formed Unicode', async () => {
  const store = open(file())
  const keys = ['\uD800', '\uD801', '\uFFFD', 'a', 'A', 'a\u0000', 'ä', 'a\u0308', '😀', '\uD83D', '\u0001\u0011', '\u0011\u0001']
  await store.transact(keys, () => Object.fromEntries(keys.map((k, i) => [k, i])))
  for (const [i, k] of keys.entries()) expect(await store.read(k), JSON.stringify(k)).toBe(i)
  await store.transact(['\uD800', '\uD801'], (rows) => ({ '\uD800': null, '\uD801': `${String(rows.get('\uD801'))}!` }))
  expect([await store.read('\uD800'), await store.read('\uD801'), await store.read('\uFFFD')]).toEqual([undefined, '1!', 2])
  // a prefix is the first code units of a key, whatever they are
  await store.transact(['\uD83Dx', '😀y'], () => ({ '\uD83Dx': { expires: 1 }, '😀y': { expires: 1 } }))
  expect(await store.sweep('\uD83D', 10)).toBe(2)
  expect(await store.read('😀')).toBe(8)
})

test('a store that is opened is not made and not changed: no file, and a file without the table stays as it is', () => {
  const empty = file()
  writeFileSync(empty, '')
  expect(() => sqliteLoginStore(empty, { mustExist: true })).toThrow('not initialized')
  expect([statSync(empty).size, existsSync(`${empty}-wal`)]).toEqual([0, false])
})

test('a store that must exist is not made', () => {
  const path = file()
  expect(() => sqliteLoginStore(path, { mustExist: true })).toThrow('does not exist')
  expect(existsSync(path)).toBe(false)
  open(path).close()
  open(path, { mustExist: true })
})

test('what a change throws is thrown on and nothing of it is written; a row that was not named is refused, with the rows beside it', async () => {
  const store = open(file())
  await store.transact(['a', 'b'], () => ({ a: 1, b: 1 }))
  const boom = new Error('the change')
  expect(await codeOf(store.transact(['a', 'b'], () => { throw boom }))).toBe(boom)
  await expect(store.transact(['a'], () => ({ a: 2, b: 2 }))).rejects.toThrow()
  await expect(store.transact(['a'], () => ({ a: () => 1 } as never))).rejects.toThrow()
  expect([await store.read('a'), await store.read('b')]).toEqual([1, 1])
  // and the store takes the next transaction
  await store.transact(['a'], () => ({ a: 3 }))
  expect(await store.read('a')).toBe(3)
})

test('sweep removes the rows under the exact prefix that have run out, and no other', async () => {
  const store = open(file())
  const rows = {
    'login/a/attempt/1': { expires: 100 }, 'login/a/attempt/2': { expires: 101 }, 'login/a/attempt/3': { open: true },
    'login/a/self': { log: 'x' }, 'login/ab/attempt/1': { expires: 1 }, 'LOGIN/a/attempt/1': { expires: 1 }, 'login/a%/x': { expires: 1 }, 'login/a_/x': { expires: 1 },
  }
  await store.transact(Object.keys(rows), () => rows)
  expect(await store.sweep('login/a/', 100)).toBe(1)
  expect(await store.read('login/a/attempt/1')).toBeUndefined()
  for (const key of Object.keys(rows).slice(1)) expect(await store.read(key), key).toEqual((rows as Record<string, unknown>)[key])
  // a prefix is text as it stands: neither a pattern nor folded
  expect(await store.sweep('login/a%', 100)).toBe(1)
  expect(await store.read('login/a_/x')).toEqual({ expires: 1 })
  expect(await store.sweep('login/a', 1_000)).toBe(3)
  expect(await store.read('LOGIN/a/attempt/1')).toEqual({ expires: 1 })
  await expect(store.sweep('', 1)).rejects.toThrow(TypeError)
  await expect(store.read('')).rejects.toThrow(TypeError)
})

/** in which of the store's files a text stands, as bytes */
const standsIn = (path: string, text: string): string[] => ['', '-wal', '-shm'].filter((x) => existsSync(path + x) && readFileSync(path + x).includes(text)).map((x) => x || 'file')

test('what is gone from the store is gone from its files after a sweep: removed, written over, run out; what stays, stays', async () => {
  const path = file()
  const store = open(path)
  for (let i = 0; i < 40; i++) await store.transact([`keep/${i}`], () => ({ [`keep/${i}`]: { filler: 'x'.repeat(200), i } }))
  await store.transact(['login/handed/1', 'login/handed/2', 'login/handed/3', 'login/self'], () => ({
    'login/handed/1': { name: 'MARKE-ERSTE-FASSUNG', picture: 'P'.repeat(3000), expires: 100 },
    'login/handed/2': { name: 'MARKE-ENTFERNT', expires: 5_000 },
    'login/handed/3': { name: 'MARKE-ABGELAUFEN', expires: 100 },
    'login/self': { name: 'MARKE-BLEIBT' },
  }))
  // written over by a shorter row, removed by a change, and left to run out
  await store.transact(['login/handed/1'], () => ({ 'login/handed/1': { name: 'MARKE-ZWEITE-FASSUNG', expires: 5_000 } }))
  await store.transact(['login/handed/1', 'login/handed/2'], () => ({ 'login/handed/1': null, 'login/handed/2': null }))
  // before a sweep the earlier pages are still in the write-ahead log (this is what the sweep is for)
  expect(standsIn(path, 'MARKE-ENTFERNT')).not.toEqual([])
  expect(await store.sweep('login/handed/', 1_000)).toBe(1)
  for (const gone of ['MARKE-ERSTE-FASSUNG', 'MARKE-ZWEITE-FASSUNG', 'MARKE-ENTFERNT', 'MARKE-ABGELAUFEN']) expect(standsIn(path, gone), gone).toEqual([])
  expect(standsIn(path, 'MARKE-BLEIBT')).toEqual(['file'])
  expect(await store.read('login/self')).toEqual({ name: 'MARKE-BLEIBT' })
  expect(await store.read('keep/7')).toEqual({ filler: 'x'.repeat(200), i: 7 })
  // also with a second connection open on the file (the service's own check opens one)
  const other = open(path)
  await store.transact(['login/handed/4'], () => ({ 'login/handed/4': { name: 'MARKE-SPAETER', expires: 100 } }))
  expect(await other.read('login/handed/4')).toEqual({ name: 'MARKE-SPAETER', expires: 100 })
  await store.sweep('login/handed/', 1_000)
  expect(standsIn(path, 'MARKE-SPAETER')).toEqual([])
  expect(await other.read('login/self')).toEqual({ name: 'MARKE-BLEIBT' })
})

test('a file whose rows were removed by a store that only marked its pages free is written anew at the first sweep', async () => {
  const path = file()
  // as the store before did it: no zeros over what is removed
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('CREATE TABLE login_rows (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID')
  const put = db.prepare('INSERT INTO login_rows (key, value) VALUES (?, ?)')
  for (let i = 0; i < 40; i++) put.run(`k${i}`, JSON.stringify({ filler: 'x'.repeat(200), i }))
  put.run('alt', JSON.stringify({ name: 'MARKE-VON-FRUEHER' }))
  db.prepare('DELETE FROM login_rows WHERE key = ?').run('alt')
  db.close()
  expect(standsIn(path, 'MARKE-VON-FRUEHER')).toEqual(['file'])
  const store = open(path, { mustExist: true })
  // opening changes nothing
  expect(standsIn(path, 'MARKE-VON-FRUEHER')).toEqual(['file'])
  expect(await store.sweep('login/', 1)).toBe(0)
  expect(standsIn(path, 'MARKE-VON-FRUEHER')).toEqual([])
})

test('a reader on the file holds the write-ahead log: what was swept stands in the log until a sweep after the reader ended', async () => {
  const path = file()
  const store = open(path)
  for (let i = 0; i < 20; i++) await store.transact([`keep/${i}`], () => ({ [`keep/${i}`]: { filler: 'x'.repeat(200), i } }))
  await store.sweep('login/', 1)
  expect(statSync(`${path}-wal`).size).toBe(0)
  await store.transact(['login/handed/0'], () => ({ 'login/handed/0': { name: 'MARKE-VOR-DEM-LESER', expires: 100 } }))
  // another connection begins to read and does not end (a look at the store by another process, a backup)
  const reader = new DatabaseSync(path)
  reader.exec('BEGIN')
  const seenByReader = reader.prepare('SELECT count(*) AS n FROM login_rows WHERE value LIKE ?')
  expect(reader.prepare('SELECT count(*) AS n FROM login_rows').get()).toEqual({ n: 21 })
  await store.transact(['login/handed/1'], () => ({ 'login/handed/1': { name: 'MARKE-UNTER-LESER', expires: 100 } }))
  // the sweep removes both rows for every read that begins after it. The reader that began before keeps
  // its earlier view until it ends: it still reads the row that was there when it began, and never the
  // one written after
  expect(await store.sweep('login/handed/', 1_000)).toBe(2)
  expect([await store.read('login/handed/0'), await store.read('login/handed/1')]).toEqual([undefined, undefined])
  expect([seenByReader.get('%MARKE-VOR-DEM-LESER%'), seenByReader.get('%MARKE-UNTER-LESER%')]).toEqual([{ n: 1 }, { n: 0 }])
  // but the log cannot be cut while the reader holds it, and the row's bytes stand in it
  expect(statSync(`${path}-wal`).size).toBeGreaterThan(0)
  expect(standsIn(path, 'MARKE-UNTER-LESER')).toEqual(['-wal'])
  // a sweep that finds nothing to remove still tries, and comes through once the reader ended
  expect(await store.sweep('login/handed/', 1_000)).toBe(0)
  expect(standsIn(path, 'MARKE-UNTER-LESER')).toEqual(['-wal'])
  reader.exec('COMMIT')
  reader.close()
  expect(await store.sweep('login/handed/', 1_000)).toBe(0)
  expect(statSync(`${path}-wal`).size).toBe(0)
  expect([standsIn(path, 'MARKE-UNTER-LESER'), standsIn(path, 'MARKE-VOR-DEM-LESER')]).toEqual([[], []])
  expect(await store.read('keep/3')).toEqual({ filler: 'x'.repeat(200), i: 3 })
})

test('what was removed before reaches no clean file while a reader holds the log, and does at the first sweep after it ended', async () => {
  const path = file()
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('CREATE TABLE login_rows (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID')
  const put = db.prepare('INSERT INTO login_rows (key, value) VALUES (?, ?)')
  for (let i = 0; i < 40; i++) put.run(`k${i}`, JSON.stringify({ filler: 'x'.repeat(200), i }))
  put.run('alt', JSON.stringify({ name: 'MARKE-VON-FRUEHER-2' }))
  db.prepare('DELETE FROM login_rows WHERE key = ?').run('alt')
  db.exec('BEGIN')
  db.prepare('SELECT count(*) AS n FROM login_rows').get()
  const store = open(path, { mustExist: true })
  expect(await store.sweep('login/', 1)).toBe(0)
  expect(standsIn(path, 'MARKE-VON-FRUEHER-2')).not.toEqual([])
  db.exec('COMMIT')
  db.close()
  expect(await store.sweep('login/', 1)).toBe(0)
  expect(standsIn(path, 'MARKE-VON-FRUEHER-2')).toEqual([])
})
