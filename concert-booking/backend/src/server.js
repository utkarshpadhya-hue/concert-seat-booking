import app from './app.js';
import { env } from './config/env.js';
import './database/db.js'; // opens the SQLite connection and applies the schema

app.listen(env.port, () => {
  console.log(`API running on http://localhost:${env.port} (${env.nodeEnv})`);
});
