// The login rows of the service in one SQLite file (`node:sqlite`). Node only.
//
// The library's `LoginStore` has one task, `transact(keys, change)`: run `change` in one transaction over
// the rows named and write what it returns. Here:
//   - every store is a connection of its own to the file;
//   - a transaction is `BEGIN IMMEDIATE`: the write lock of the whole file is taken before a row is read,
//     so two transactions never overlap, whichever rows they name (also a row that does not exist yet),
//     on one connection or two;
//   - `change` runs once, synchronously, under that lock; what it returns is checked (`rowWrites`) and
//     written in the same transaction; what it throws is thrown on, and nothing is written;
//   - the lock not had within `busyMs`: `failed` (nothing was begun);
//   - an error before the commit: the transaction is rolled back, `failed`;
//   - an error of the commit itself: where the connection still holds the transaction it did not commit
//     (it is rolled back, `failed`); where it does not, the end is not known: `unknown`. Nothing is run a
//     second time here: the library decides what an unknown end means;
// Keys are held as the hex of their UTF-16 code units (`held`), so every key a caller may name is a row
// of its own.
//   - a rollback that fails, and a commit whose end is not known, leave a connection nobody can trust: it
//     may still hold the transaction, and a read on it would see rows that were never committed. That
//     connection is closed (which gives up whatever it held) and the next call opens a new one.
//
// The file is in WAL mode with `synchronous = FULL`: a commit that returned is on the disk.
import { existsSync } from 'node:fs'
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { LoginStoreError, rowCopy, rowExpired, rowWrites, stepKeys, type Change, type LoginStore } from 'rltp-login/login-service'

export interface SqliteStoreOptions {
  /** how long a transaction waits for the file's write lock, in ms (default 250): the connection is
   *  synchronous, so the whole process waits with it */
  busyMs?: number
  /** the store is opened, not made: its file and its table must be there already, and opening changes
   *  nothing in the file (default false: the file and the table are made where they are missing) */
  mustExist?: boolean
  /** tests: how the next transaction ends, asked once per transaction after its change ran: the commit
   *  fails, or its answer is lost (written or not), or the rollback of a transaction given up fails */
  fault?: () => 'failed' | 'unknown-written' | 'unknown-lost' | 'rollback-fails' | undefined
}

export interface SqliteLoginStore extends LoginStore {
  close(): void
}

type Row = { value: string }
interface Connection { db: DatabaseSync, get: StatementSync, put: StatementSync, del: StatementSync, under: StatementSync }

/** A key as the database holds it: its UTF-16 code units in hex. Every text a `LoginStore` may be given
 *  as a key has its own image (SQLite's TEXT would fold two unpaired surrogates into one character), and a
 *  key begins with a prefix exactly where its image begins with the prefix's image. */
const held = (key: string): string => { let out = ''; for (let i = 0; i < key.length; i++) out += key.charCodeAt(i).toString(16).padStart(4, '0'); return out }

/** A store on a connection of its own to the file at `path` (made where it does not exist, unless
 *  `mustExist`). */
export function sqliteLoginStore (path: string, opts: SqliteStoreOptions = {}): SqliteLoginStore {
  const connect = (): Connection => {
    // asked at every opening, also when a connection is opened anew
    if (opts.mustExist && !existsSync(path)) throw new Error('the store does not exist')
    const db = new DatabaseSync(path)
    try {
      db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(opts.busyMs ?? 250))}`)
      if (opts.mustExist) {
        // nothing is made on the way in: a file without the table is not a store
        if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'login_rows'").get() === undefined) throw new Error('the store is not initialized')
      } else {
        db.exec('PRAGMA journal_mode = WAL')
        db.exec('CREATE TABLE IF NOT EXISTS login_rows (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID')
      }
      db.exec('PRAGMA synchronous = FULL')
      // what is removed or written over is written over with zeros in the file, not only marked free: a
      // row that is gone is gone from the pages too (a setting of the connection, not of the file)
      db.exec('PRAGMA secure_delete = ON')
      return {
        db,
        get: db.prepare('SELECT value FROM login_rows WHERE key = ?'),
        put: db.prepare('INSERT INTO login_rows (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
        del: db.prepare('DELETE FROM login_rows WHERE key = ?'),
        under: db.prepare('SELECT key, value FROM login_rows WHERE substr(key, 1, ?) = ?'),
      }
    } catch (e) { try { db.close() } catch { /* it never opened */ } throw e }
  }
  let conn0: Connection | null = connect()
  let closed = false
  const failed = (what: string, cause?: unknown): LoginStoreError => new LoginStoreError('failed', what, { cause })
  /** the connection of this call: the one held, or a new one where the last was given up */
  const conn = (): Connection => {
    if (closed) throw failed('the store is closed')
    try { return (conn0 ??= connect()) } catch (e) { throw failed('the store cannot be opened', e) }
  }
  /** the connection cannot be trusted any more: closing it gives up whatever it still held */
  const discard = (): void => {
    const c = conn0
    conn0 = null
    try { c?.db.close() } catch { /* nothing more can be done with it */ }
  }
  /** the transaction is given up; where even that fails, the connection goes, and the end is not known */
  const rollback = (c: Connection, fails = false): void => {
    if (!c.db.isTransaction) return
    try {
      if (fails) throw new Error('fault of the test')
      c.db.exec('ROLLBACK')
    } catch (e) {
      discard()
      throw new LoginStoreError('unknown', 'the rollback failed', { cause: e })
    }
  }
  /** one transaction: `work` under the file's write lock, then the commit */
  const transaction = <T>(work: (c: Connection) => T): T => {
    const c = conn()
    try { c.db.exec('BEGIN IMMEDIATE') } catch (e) { throw failed('the store is busy', e) }
    let result: T
    try { result = work(c) } catch (e) { rollback(c); throw e }
    const fault = opts.fault?.()
    if (fault === 'failed' || fault === 'unknown-lost' || fault === 'rollback-fails') {
      rollback(c, fault === 'rollback-fails')
      throw new LoginStoreError(fault === 'failed' ? 'failed' : 'unknown', 'fault of the test')
    }
    try { c.db.exec('COMMIT') } catch (e) {
      // still in the transaction: it did not commit, and giving it up is certain
      if (c.db.isTransaction) { rollback(c); throw failed('the commit failed', e) }
      discard()
      throw new LoginStoreError('unknown', 'the end of the commit is not known', { cause: e })
    }
    if (fault === 'unknown-written') throw new LoginStoreError('unknown', 'fault of the test')
    return result
  }
  /**
   * After a sweep nothing of what is gone lingers in the files, once two things came through. The
   * write-ahead log holds earlier versions of the pages it changed: it is written back and cut to nothing
   * (a checkpoint). And once per store the file is written anew, for what was removed before this
   * connection (by a store that only marked its pages free).
   *
   * Neither is certain at a given sweep: a connection that reads at that moment (another process that
   * looks at the store, a backup) holds the log, and the checkpoint cannot cut it. Then what was removed
   * is gone from the rows and still stands in the log, until a sweep after that reader ended; the sweeps
   * come every minute and each tries again. The rewrite goes through the log like any write, so a reader
   * does not stop it, but what it wrote reaches the file only with the checkpoint; another writer at
   * that moment does stop it, and it is tried again. Each of the two is tried on its own, and neither
   * changes a row. Answers whether the log is cut now.
   */
  let rewritten = false
  const scrub = (): boolean => {
    let c: Connection
    try { c = conn() } catch { return false }
    if (c.db.isTransaction) return false
    if (!rewritten) { try { c.db.exec('VACUUM'); rewritten = true } catch { /* another writer is in the way: the next sweep tries again */ } }
    try {
      const done = c.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() as { busy?: number } | undefined
      return done?.busy === 0
    } catch { return false }
  }
  /** a database call: its error is the store's, not the caller's */
  const sql = <T>(call: () => T): T => { try { return call() } catch (e) { throw failed('the store failed', e) } }

  return {
    async transact (keys: readonly string[], change: Change): Promise<void> {
      const named = stepKeys(keys)
      transaction((c) => {
        const rows = new Map<string, ReturnType<typeof rowCopy>>()
        for (const key of named) {
          const row = sql(() => c.get.get(held(key)) as Row | undefined)
          if (row !== undefined) rows.set(key, sql(() => rowCopy(JSON.parse(row.value))))
        }
        // the change's own error and a row it may not write are thrown on as they are
        const writes = rowWrites(named, change(rows))
        for (const [key, value] of writes) sql(() => (value === null ? c.del.run(held(key)) : c.put.run(held(key), JSON.stringify(value))))
      })
    },
    async read (key: string) {
      if (typeof key !== 'string' || key === '') throw new TypeError('read: the key is text and not empty')
      const c = conn()
      // never inside a transaction: a connection that still held one was given up before
      const row = sql(() => c.get.get(held(key)) as Row | undefined)
      return row === undefined ? undefined : rowCopy(JSON.parse(row.value))
    },
    async sweep (prefix: string, now: number): Promise<number> {
      if (typeof prefix !== 'string' || prefix === '') throw new TypeError('sweep: the prefix is text and not empty')
      if (typeof now !== 'number' || !Number.isFinite(now)) throw new TypeError('sweep: now is a time')
      // one transaction: a row renewed by another connection is seen renewed or removed before, never between
      const swept = transaction((c) => {
        let removed = 0
        // the image of a key begins with the image of the prefix exactly where the key begins with the prefix
        const image = held(prefix)
        for (const row of sql(() => c.under.all(image.length, image) as Array<{ key: string, value: string }>)) {
          if (!rowExpired(rowCopy(JSON.parse(row.value)), now)) continue
          sql(() => c.del.run(row.key))
          removed++
        }
        return removed
      })
      scrub()
      return swept
    },
    close () { closed = true; discard() },
  }
}
