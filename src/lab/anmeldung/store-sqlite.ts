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
//     second time here: the library decides what an unknown end means.
//
// The file is in WAL mode with `synchronous = FULL`: a commit that returned is on the disk.
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { LoginStoreError, rowCopy, rowExpired, rowWrites, stepKeys, type Change, type LoginStore } from 'rltp-login/login-service'

export interface SqliteStoreOptions {
  /** how long a transaction waits for the file's write lock, in ms (default 2000) */
  busyMs?: number
  /** tests: how the commit of the next transaction ends, asked once per transaction right before it */
  fault?: () => 'failed' | 'unknown-written' | 'unknown-lost' | undefined
}

export interface SqliteLoginStore extends LoginStore {
  close(): void
}

type Row = { value: string }

/** A store on a connection of its own to the file at `path` (made where it does not exist). */
export function sqliteLoginStore (path: string, opts: SqliteStoreOptions = {}): SqliteLoginStore {
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(opts.busyMs ?? 2000))}`)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = FULL')
  db.exec('CREATE TABLE IF NOT EXISTS login_rows (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID')
  const get: StatementSync = db.prepare('SELECT value FROM login_rows WHERE key = ?')
  const put: StatementSync = db.prepare('INSERT INTO login_rows (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
  const del: StatementSync = db.prepare('DELETE FROM login_rows WHERE key = ?')
  const under: StatementSync = db.prepare('SELECT key, value FROM login_rows WHERE substr(key, 1, ?) = ?')

  const failed = (what: string, cause: unknown): LoginStoreError => new LoginStoreError('failed', what, { cause })
  /** the transaction is given up; where even that fails, its end is not known */
  const rollback = (): void => {
    if (!db.isTransaction) return
    try { db.exec('ROLLBACK') } catch (e) { throw new LoginStoreError('unknown', 'the rollback failed', { cause: e }) }
  }
  /** one transaction: `work` under the file's write lock, then the commit */
  const transaction = <T>(work: () => T): T => {
    try { db.exec('BEGIN IMMEDIATE') } catch (e) { throw failed('the store is busy', e) }
    let result: T
    try { result = work() } catch (e) { rollback(); throw e }
    const fault = opts.fault?.()
    if (fault === 'failed' || fault === 'unknown-lost') {
      rollback()
      throw new LoginStoreError(fault === 'failed' ? 'failed' : 'unknown', 'fault of the test')
    }
    try { db.exec('COMMIT') } catch (e) {
      // still in the transaction: it did not commit, and giving it up is certain
      if (db.isTransaction) { rollback(); throw failed('the commit failed', e) }
      throw new LoginStoreError('unknown', 'the end of the commit is not known', { cause: e })
    }
    if (fault === 'unknown-written') throw new LoginStoreError('unknown', 'fault of the test')
    return result
  }
  /** a database call of a transaction: its error is the store's, not the caller's */
  const sql = <T>(call: () => T): T => { try { return call() } catch (e) { throw failed('the store failed', e) } }

  return {
    async transact (keys: readonly string[], change: Change): Promise<void> {
      const named = stepKeys(keys)
      transaction(() => {
        const rows = new Map<string, ReturnType<typeof rowCopy>>()
        for (const key of named) {
          const row = sql(() => get.get(key) as Row | undefined)
          if (row !== undefined) rows.set(key, sql(() => rowCopy(JSON.parse(row.value))))
        }
        // the change's own error and a row it may not write are thrown on as they are
        const writes = rowWrites(named, change(rows))
        for (const [key, value] of writes) sql(() => (value === null ? del.run(key) : put.run(key, JSON.stringify(value))))
      })
    },
    async read (key: string) {
      if (typeof key !== 'string' || key === '') throw new TypeError('read: the key is text and not empty')
      const row = sql(() => get.get(key) as Row | undefined)
      return row === undefined ? undefined : rowCopy(JSON.parse(row.value))
    },
    async sweep (prefix: string, now: number): Promise<number> {
      if (typeof prefix !== 'string' || prefix === '') throw new TypeError('sweep: the prefix is text and not empty')
      if (typeof now !== 'number' || !Number.isFinite(now)) throw new TypeError('sweep: now is a time')
      // one transaction: a row renewed by another connection is seen renewed or removed before, never between
      return transaction(() => {
        let removed = 0
        // the database narrows by the first characters (no pattern, no case folding); the rule is `startsWith`
        for (const row of sql(() => under.all([...prefix].length, prefix) as Array<{ key: string, value: string }>)) {
          if (!row.key.startsWith(prefix) || !rowExpired(rowCopy(JSON.parse(row.value)), now)) continue
          sql(() => del.run(row.key))
          removed++
        }
        return removed
      })
    },
    close () { db.close() },
  }
}
