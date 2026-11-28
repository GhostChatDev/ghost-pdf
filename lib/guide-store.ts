import { Pool } from "pg";
import { DAILY_QUESTIONS, SERVER_DAILY_QUESTIONS } from "./guide-daily";

// One row per guide question. It stores counts, the price and the real cost, never the question or the page text.
// A reservation that is never finished (the server died) stops counting after RESERVATION_MINUTES by itself.
export const PRICE_TENTH_CENTS = 4; // 0.4 cents, kept as a whole number so money is never a float
export const RESERVATION_MINUTES = 2;

export class StoreError extends Error {}

let pool: Pool | null = null;
let poolUrl = "";
let ready: Promise<void> | null = null;

export function getPool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new StoreError("DATABASE_URL is not set");
  if (!pool || poolUrl !== url) {
    void pool?.end().catch(() => undefined);
    pool = new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000 });
    poolUrl = url;
    ready = null;
  }
  return pool;
}

export async function closeStore() {
  const old = pool;
  pool = null; poolUrl = ""; ready = null;
  await old?.end();
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS guide_requests (
  id uuid PRIMARY KEY,
  client_id text NOT NULL,
  account_id text,
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'answered', 'failed')),
  free boolean NOT NULL,
  price_tenth_cents integer NOT NULL DEFAULT 0,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cache_read_tokens integer NOT NULL DEFAULT 0,
  cache_write_tokens integer NOT NULL DEFAULT 0,
  cost_micro_usd integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS guide_requests_created_idx ON guide_requests (created_at);
CREATE INDEX IF NOT EXISTS guide_requests_account_idx ON guide_requests (account_id, created_at);
CREATE INDEX IF NOT EXISTS guide_requests_client_idx ON guide_requests (client_id);`;

async function db(): Promise<Pool> {
  const p = getPool();
  ready ??= p.query(SCHEMA).then(() => undefined);
  try { await ready; } catch (error) { ready = null; throw error; }
  return p;
}

const COUNTED = `(status = 'answered' OR (status = 'reserved' AND created_at > now() - interval '${RESERVATION_MINUTES} minutes'))`;

export type Reserve =
  | { ok: true; free: boolean; remaining: number }
  | { ok: false; reason: "duplicate" | "signin" | "daily" | "global" };

// One transaction under a lock, so two requests at once cannot both take the last question.
export async function reserve(id: string, clientId: string, accountId: string | null): Promise<Reserve> {
  const p = await db();
  const client = await p.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(7311)");
    const dup = await client.query("SELECT 1 FROM guide_requests WHERE id = $1", [id]);
    if (dup.rowCount) { await client.query("ROLLBACK"); return { ok: false, reason: "duplicate" }; }
    const global = await client.query(`SELECT count(*)::int AS n FROM guide_requests WHERE ${COUNTED} AND created_at > now() - interval '24 hours'`);
    if (global.rows[0].n >= SERVER_DAILY_QUESTIONS) { await client.query("ROLLBACK"); return { ok: false, reason: "global" }; }
    const freeRow = await client.query(`SELECT count(*)::int AS n FROM guide_requests WHERE client_id = $1 AND free AND ${COUNTED}`, [clientId]);
    const freeUsed = freeRow.rows[0].n > 0;
    let used = 0;
    if (accountId) {
      const mine = await client.query(`SELECT count(*)::int AS n FROM guide_requests WHERE account_id = $1 AND ${COUNTED} AND created_at > now() - interval '24 hours'`, [accountId]);
      used = mine.rows[0].n;
      if (used >= DAILY_QUESTIONS) { await client.query("ROLLBACK"); return { ok: false, reason: "daily" }; }
    } else if (freeUsed) {
      await client.query("ROLLBACK"); return { ok: false, reason: "signin" };
    }
    const free = !freeUsed;
    await client.query("INSERT INTO guide_requests (id, client_id, account_id, free) VALUES ($1, $2, $3, $4)", [id, clientId, accountId, free]);
    await client.query("COMMIT");
    return { ok: true, free, remaining: accountId ? DAILY_QUESTIONS - used - 1 : 0 };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function complete(id: string, done: { priceTenthCents: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; costMicroUsd: number }) {
  const p = await db();
  await p.query(
    `UPDATE guide_requests SET status = 'answered', price_tenth_cents = $2, input_tokens = $3, output_tokens = $4,
       cache_read_tokens = $5, cache_write_tokens = $6, cost_micro_usd = $7, finished_at = now() WHERE id = $1`,
    [id, done.priceTenthCents, done.inputTokens, done.outputTokens, done.cacheReadTokens, done.cacheWriteTokens, done.costMicroUsd],
  );
}

// A question that got no answer is given back.
export async function release(id: string) {
  const p = await db();
  await p.query("UPDATE guide_requests SET status = 'failed', finished_at = now() WHERE id = $1 AND status = 'reserved'", [id]);
}
