import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

/**
 * Opens a SQLite database, enforces foreign keys and applies schema.sql.
 * Used by the app (db.js) and by the tests (with ':memory:').
 */
export function createDatabase(filename) {
  const inMemory = filename === ':memory:';
  if (!inMemory) fs.mkdirSync(path.dirname(filename), { recursive: true });

  const db = new Database(filename);

  // Foreign keys are OFF by default in plain SQLite and the setting is per connection.
  // better-sqlite3 usually turns them on already, but we set it explicitly so the
  // guarantee never depends on how the library was compiled.
  db.pragma('foreign_keys = ON');
  // WAL lets reads continue while a write is in progress (not applicable to :memory:).
  if (!inMemory) db.pragma('journal_mode = WAL');
  // Wait up to 5s for a lock instead of failing instantly with SQLITE_BUSY.
  db.pragma('busy_timeout = 5000');

  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  return db;
}
