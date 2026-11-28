import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/guide/route";
import { consumeGuideRateLimit } from "../lib/guide-limit";

vi.mock("@anthropic-ai/sdk", () => ({
  default: class Anthropic {
    messages = { create: vi.fn() };
  },
}));
vi.mock("../lib/guide-limit", () => ({ consumeGuideRateLimit: vi.fn(() => ({ allowed: true, retryAfter: 0 })) }));

function request(body: unknown, includeLength = true): Request {
  const json = JSON.stringify(body);
  return new Request("http://localhost/api/guide", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(includeLength ? { "content-length": String(json.length) } : {}),
    },
    body: json,
  });
}

const valid = { question: "What does this page say?", pageText: "The quick brown fox", pageNumber: 2, documentName: "guide.pdf" };

describe("guide route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.ANTHROPIC_API_KEY;
  });

  it("rejects missing fields and image-only pages before calling AI", async () => {
    let response = await POST(request({ ...valid, question: " " }));
    expect(response.status).toBe(400);
    response = await POST(request({ ...valid, pageText: " " }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "This page has no selectable text. If it is a scanned or image-only page, OCR is needed before the guide can read it." });
    expect(consumeGuideRateLimit).not.toHaveBeenCalled();
  });

  it("accepts the browser's request fields", async () => {
    const response = await POST(request(valid));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "AI guidance is not configured on this server." });
  });

  it("enforces declared request size without buffering oversized input", async () => {
    const response = await POST(request(valid, false));
    expect(response.status).toBe(411);
    const huge = new Request("http://localhost/api/guide", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "120000" },
      body: "{}",
    });
    expect((await POST(huge)).status).toBe(413);
  });
});
