import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';
import { migrate } from './migrate.js';

export async function reset({ seed = true } = {}) {
  const client = await pool.connect();
  try {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(client);
    if (seed) {
      const { seed: runSeed } = await import('../seed/seed.js');
      return await runSeed(client);
    }
    return null;
  } finally {
    client.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const counts = await reset();
    if (counts) for (const [table, n] of Object.entries(counts)) console.log(`${table.padEnd(24)} ${n}`);
    console.log('Database reset complete.');
  } finally {
    await pool.end();
  }
}
