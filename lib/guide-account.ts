// The one place the app talks to the sign-in and balance service.
// ASSUMED CONTRACT (not Ghost Chat's confirmed API): when GHOST_ACCOUNT_URL is set,
//   GET  {url}/me     with "Authorization: Bearer <token>" -> 200 {"id": string, "balanceTenthCents": integer}, else 401
//   POST {url}/debit  {"amountTenthCents": integer, "requestId": string} -> 2xx when charged
// Without GHOST_ACCOUNT_URL nobody can sign in, so only the one free question works.
export type Account = { id: string; balanceTenthCents: number };

function base(): string | null {
  const url = process.env.GHOST_ACCOUNT_URL;
  return url ? url.replace(/\/+$/, "") : null;
}

function bearer(request: Request): string | null {
  const match = /^Bearer\s+(\S{8,512})$/.exec(request.headers.get("authorization") ?? "");
  return match ? match[1] : null;
}

// Returns null for a signed-out visitor. Throws when the service cannot be reached, so the route fails closed.
export async function getAccount(request: Request): Promise<Account | null> {
  const url = base();
  const token = bearer(request);
  if (!url || !token) return null;
  const response = await fetch(`${url}/me`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(`account service answered ${response.status}`);
  const data = await response.json() as { id?: unknown; balanceTenthCents?: unknown };
  if (typeof data.id !== "string" || !data.id || typeof data.balanceTenthCents !== "number" || !Number.isInteger(data.balanceTenthCents)) {
    throw new Error("account service sent an unreadable answer");
  }
  return { id: data.id, balanceTenthCents: data.balanceTenthCents };
}

export async function debit(request: Request, amountTenthCents: number, requestId: string): Promise<boolean> {
  const url = base();
  const token = bearer(request);
  if (!url || !token) return false;
  try {
    const response = await fetch(`${url}/debit`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ amountTenthCents, requestId }), signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch { return false; }
}
