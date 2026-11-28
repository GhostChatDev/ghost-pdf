// Daily question cap, counted on the server per browser (a random id in a cookie).
// A second, server-wide cap is the spending backstop: clearing cookies cannot get around it.
// Counts live in memory, so they reset when the server restarts.
export const DAILY_QUESTIONS = 20;
export const SERVER_DAILY_QUESTIONS = 500;
export const COOKIE_NAME = "gpdf_id";

type Entry = { day: string; count: number };
const perBrowser = new Map<string, Entry>();
let serverEntry: Entry = { day: "", count: 0 };

export function utcDay(now = Date.now()) { return new Date(now).toISOString().slice(0, 10); }

export function secondsUntilReset(now = Date.now()) {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now) / 1000));
}

export function readClientId(cookieHeader: string | null): string | null {
  const match = cookieHeader?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`));
  const value = match?.slice(COOKIE_NAME.length + 1) ?? "";
  return /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}

function entryFor(id: string, day: string): Entry {
  const current = perBrowser.get(id);
  if (current && current.day === day) return current;
  if (perBrowser.size > 5000) for (const [key, value] of perBrowser) if (value.day !== day) perBrowser.delete(key);
  const fresh = { day, count: 0 };
  perBrowser.set(id, fresh);
  return fresh;
}

export function consumeDailyQuota(id: string, now = Date.now()) {
  const day = utcDay(now);
  if (serverEntry.day !== day) serverEntry = { day, count: 0 };
  const mine = entryFor(id, day);
  if (mine.count >= DAILY_QUESTIONS) return { allowed: false as const, remaining: 0, reason: "browser" as const };
  if (serverEntry.count >= SERVER_DAILY_QUESTIONS) return { allowed: false as const, remaining: 0, reason: "server" as const };
  mine.count += 1;
  serverEntry.count += 1;
  return { allowed: true as const, remaining: DAILY_QUESTIONS - mine.count, reason: null };
}

// A question that got no answer does not count against the person.
export function refundDailyQuota(id: string, now = Date.now()) {
  const day = utcDay(now);
  const mine = perBrowser.get(id);
  if (mine && mine.day === day && mine.count > 0) mine.count -= 1;
  if (serverEntry.day === day && serverEntry.count > 0) serverEntry.count -= 1;
}
