import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Real Postgres: the CI database when DATABASE_URL is set, otherwise a throwaway local one.
const create = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create }; } }));
vi.mock("../lib/guide-limit", () => ({ consumeGuideRateLimit: () => ({ allowed: true, retryAfter: 0 }) }));
const getAccount = vi.fn();
const debit = vi.fn();
vi.mock("../lib/guide-account", () => ({ getAccount: (r: Request) => getAccount(r), debit: (...a: unknown[]) => debit(...a) }));

import { POST } from "../app/api/guide/route";
import { PRICE_TENTH_CENTS, closeStore, getPool } from "../lib/guide-store";
import { DAILY_QUESTIONS, SERVER_DAILY_QUESTIONS } from "../lib/guide-daily";

let stop: (() => Promise<void>) | null = null;
const SECRET_PAGE = "SECRET-PAGE-TEXT-9931";
const SECRET_Q = "SECRET-QUESTION-7742";

beforeAll(async () => {
  if (!process.env.DATABASE_URL) {
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    const dir = mkdtempSync(join(tmpdir(), "gpdf-pg-"));
    const pg = new EmbeddedPostgres({ databaseDir: dir, user: "postgres", password: "pw", port: 54329, persistent: false, initdbFlags: ["--locale=C", "--lc-messages=C"] });
    await pg.initialise(); await pg.start();
    process.env.DATABASE_URL = "postgres://postgres:pw@localhost:54329/postgres";
    stop = () => pg.stop();
  }
  process.env.ANTHROPIC_API_KEY = "test-key-not-real";
}, 120_000);

afterAll(async () => { await closeStore(); await stop?.(); });

beforeEach(async () => {
  vi.clearAllMocks();
  await getPool().query("DROP TABLE IF EXISTS guide_requests");
  await closeStore();
  create.mockResolvedValue({
    stop_reason: "end_turn", model: "claude-sonnet-5-5",
    content: [{ type: "text", text: "An answer." }],
    usage: { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  });
  getAccount.mockResolvedValue(null);
  debit.mockResolvedValue(true);
});

function ask(opts: { client: string; token?: string; accepted?: boolean } ) {
  const json = JSON.stringify({ question: SECRET_Q, pageText: SECRET_PAGE, pageNumber: 1, ...(opts.accepted ? { acceptedPriceTenthCents: PRICE_TENTH_CENTS } : {}) });
  return POST(new Request("http://localhost/api/guide", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(json.length), cookie: `gpdf_id=${opts.client}`, ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: json,
  }));
}
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("guide route with a real database", () => {
  it("answers one free question to a signed-out visitor, then asks for sign-in", async () => {
    const first = await ask({ client: uid(1) });
    expect(first.status).toBe(200);
    expect((await first.json()).free).toBe(true);
    const second = await ask({ client: uid(1) });
    expect(second.status).toBe(401);
    expect((await second.json()).needsSignIn).toBe(true);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("refuses a paid question when the price was not accepted, and charges only when answered", async () => {
    getAccount.mockResolvedValue({ id: "acct-a", balanceTenthCents: 100 });
    await ask({ client: uid(2), token: "token-aaaaaaaa", accepted: true }); // uses the free one
    const noPrice = await ask({ client: uid(2), token: "token-aaaaaaaa" });
    expect(noPrice.status).toBe(409);
    expect(create).toHaveBeenCalledTimes(1);
    expect(debit).not.toHaveBeenCalled();
    const paid = await ask({ client: uid(2), token: "token-aaaaaaaa", accepted: true });
    expect(paid.status).toBe(200);
    expect(debit).toHaveBeenCalledWith(expect.anything(), PRICE_TENTH_CENTS, expect.any(String));
    const body = await paid.json();
    expect(body.priceTenthCents).toBe(PRICE_TENTH_CENTS);
  });

  it("refuses when the balance is too low and does not call the AI", async () => {
    getAccount.mockResolvedValue({ id: "acct-b", balanceTenthCents: 3 });
    await ask({ client: uid(3), token: "token-bbbbbbbb", accepted: true });
    const low = await ask({ client: uid(3), token: "token-bbbbbbbb", accepted: true });
    expect(low.status).toBe(402);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("stops a signed-in account at the daily limit, even from a new browser", async () => {
    getAccount.mockResolvedValue({ id: "acct-c", balanceTenthCents: 100000 });
    for (let i = 0; i < DAILY_QUESTIONS; i++) {
      const r = await ask({ client: uid(100 + i), token: "token-cccccccc", accepted: true });
      expect(r.status).toBe(200);
    }
    const over = await ask({ client: uid(999), token: "token-cccccccc", accepted: true });
    expect(over.status).toBe(429);
    expect(create).toHaveBeenCalledTimes(DAILY_QUESTIONS);
  });

  it("holds the global cap for everyone", async () => {
    const pool = getPool();
    await pool.query("SELECT 1");
    const first = await ask({ client: uid(5) }); // creates the table
    expect(first.status).toBe(200);
    await pool.query(
      "INSERT INTO guide_requests (id, client_id, account_id, free, status) SELECT gen_random_uuid(), 'filler-' || g, 'filler-acct-' || g, false, 'answered' FROM generate_series(1, $1) g",
      [SERVER_DAILY_QUESTIONS],
    );
    const blocked = await ask({ client: uid(6) });
    expect(blocked.status).toBe(429);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the database is unreachable", async () => {
    const real = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://postgres:pw@127.0.0.1:1/none";
    try {
      const r = await ask({ client: uid(7) });
      expect(r.status).toBe(503);
      expect(create).not.toHaveBeenCalled();
    } finally { process.env.DATABASE_URL = real; await closeStore(); }
  });

  it("records real tokens and cost, and never stores or logs the question or page text", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const r = await ask({ client: uid(8) });
    expect(r.status).toBe(200);
    const { rows } = await getPool().query("SELECT * FROM guide_requests");
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("answered");
    expect(rows[0].input_tokens).toBe(1000);
    expect(rows[0].output_tokens).toBe(200);
    expect(rows[0].cost_micro_usd).toBe(4000); // 1000*2 + 200*10 per million tokens = $0.004
    const everything = JSON.stringify(rows) + JSON.stringify(info.mock.calls);
    expect(everything).not.toContain(SECRET_PAGE);
    expect(everything).not.toContain(SECRET_Q);
    info.mockRestore();
  });

  it("gives a question back when the AI fails", async () => {
    create.mockRejectedValueOnce(new Error("boom"));
    const failed = await ask({ client: uid(9) });
    expect(failed.status).toBe(502);
    const again = await ask({ client: uid(9) });
    expect(again.status).toBe(200);
  });
});
