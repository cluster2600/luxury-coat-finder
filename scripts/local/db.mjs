// Node's built-in SQLite. Keep the same SQL, migrations and service functions
// as the Worker; this small adapter implements only the D1 methods they call.
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');

export function openLocal(path = '.cache/finder/inventory.sqlite3') {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS applied(name TEXT PRIMARY KEY)');
  const tx = fn => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
  const migrations = readdirSync('migrations').filter(n => n.endsWith('.sql')).sort().map(n => 'migrations/' + n);
  tx(() => {
    for (const name of ['schema.sql', ...migrations, 'scripts/local/index.sql']) {
      if (db.prepare('SELECT 1 FROM applied WHERE name=?').get(name)) continue;
      db.exec(readFileSync(name, 'utf8'));
      db.prepare('INSERT INTO applied VALUES (?)').run(name);
    }
  });
  const DB = {
    prepare(sql) {
      const stmt = db.prepare(sql);
      let params = [];
      return {
        bind(...args) { params = args; return this; },
        async first(key) {
          const row = stmt.get(...params);
          return (key ? row?.[key] : row) ?? null;
        },
        async all() { return { results: stmt.all(...params) }; },
        execute() { return { meta: stmt.run(...params) }; },
        async run() { return this.execute(); },
      };
    },
    async batch(stmts) { return tx(() => stmts.map(s => s.execute())); },
  };
  return {
    db, DB, LOCAL_MODE: true,
    CACHE: {
      async get(key) {
        const row = db.prepare('SELECT value FROM cache WHERE key = ? AND expires > ?').get(key, Date.now());
        return row ? JSON.parse(row.value) : null;
      },
      async put(key, value, options) {
        db.prepare('INSERT OR REPLACE INTO cache VALUES (?,?,?)').run(key, value, Date.now() + options.expirationTtl * 1000);
      },
    },
  };
}
