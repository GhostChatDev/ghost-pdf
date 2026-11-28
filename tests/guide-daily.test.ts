import { describe, expect, it } from "vitest";
import { DAILY_QUESTIONS, consumeDailyQuota, readClientId, refundDailyQuota } from "../lib/guide-daily";

const id = "11111111-2222-3333-4444-555555555555";
const day = Date.UTC(2026, 0, 5, 12);

describe("daily question cap", () => {
  it("allows exactly 20 a day, counts down, then refuses", () => {
    expect(DAILY_QUESTIONS).toBe(20);
    let last = consumeDailyQuota(id, day);
    expect(last.remaining).toBe(19);
    for (let i = 1; i < 20; i++) { last = consumeDailyQuota(id, day); expect(last.allowed).toBe(true); }
    expect(last.remaining).toBe(0);
    expect(consumeDailyQuota(id, day).allowed).toBe(false);
  });
  it("starts again the next UTC day and refunds a question that got no answer", () => {
    const next = day + 86_400_000;
    expect(consumeDailyQuota(id, next).remaining).toBe(19);
    refundDailyQuota(id, next);
    expect(consumeDailyQuota(id, next).remaining).toBe(19);
  });
  it("reads only a well-formed id from the cookie", () => {
    expect(readClientId(`a=b; gpdf_id=${id}`)).toBe(id);
    expect(readClientId("gpdf_id=nope")).toBeNull();
    expect(readClientId(null)).toBeNull();
  });
});
