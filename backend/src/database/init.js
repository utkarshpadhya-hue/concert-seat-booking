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

  migrate(db); // must run before schema.sql, which creates an index on a migrated column
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  return db;
}

// schema.sql only has CREATE ... IF NOT EXISTS, which cannot add a column to a table that already exists.
// Databases created before Phase 5 therefore get their new columns here. A fresh database has no tables
// yet, so this does nothing and schema.sql creates everything.
function migrate(db) {
  const bookingsExists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'bookings'").get();
  if (!bookingsExists) return;

  const columns = db.prepare('PRAGMA table_info(bookings)').all().map((column) => column.name);
  if (!columns.includes('hold_expires_at')) {
    db.exec('ALTER TABLE bookings ADD COLUMN hold_expires_at TEXT');
    // A PENDING booking from before holds existed has no timer; let it lapse on the first sweep.
    db.exec("UPDATE bookings SET hold_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE booking_status = 'PENDING'");
  }
}
