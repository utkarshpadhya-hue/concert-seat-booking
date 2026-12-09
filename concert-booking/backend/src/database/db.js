import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { createDatabase } from './init.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Resolve the DB path relative to the backend root (same behaviour as Phase 1).
const dbFile = path.resolve(__dirname, '../..', env.dbPath);

// Shared connection used by the whole app. Phase 1 imports (health controller) keep working.
const db = createDatabase(dbFile);

export default db;
