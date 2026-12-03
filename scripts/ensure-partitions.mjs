// Create the monthly partitions of the events table for last month (recent
// history, e.g. test data on the 1st), the current month and
// the next two (the same runway as packages/worker/src/partition-maintenance.ts),
// so that a freshly migrated database accepts events whatever the date is.
// Idempotent. Called by scripts/migrate.sh. Reads DATABASE_URL.
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const now = new Date();
  for (let i = -1; i <= 2; i++) {
    const day = (n) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1)).toISOString().slice(0, 10);
    const start = day(i);
    const name = `events_y${start.slice(0, 4)}m${start.slice(5, 7)}`;
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${name} PARTITION OF events FOR VALUES FROM ('${start}') TO ('${day(i + 1)}')`,
    );
  }
} finally {
  await client.end();
}
