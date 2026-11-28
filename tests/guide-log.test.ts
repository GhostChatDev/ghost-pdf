import { describe, expect, it } from "vitest";
import { guideLogEntry, hashClientId } from "../lib/guide-log";

describe("guide log privacy", () => {
  const raw = "11111111-2222-3333-4444-555555555555";

  it("hashes the visitor id so the raw id is never logged", () => {
    const hashed = hashClientId(raw);
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toContain(raw);
    expect(hashClientId(raw)).toBe(hashed);
    expect(hashClientId("other")).not.toBe(hashed);
  });

  it("logs the page length but none of the page text, the question or the raw id", () => {
    const pageText = "Secret quarterly figures on this page";
    const line = JSON.stringify(guideLogEntry(raw, 3, pageText, "answered"));
    const entry = JSON.parse(line);
    expect(entry).toEqual({ event: "guide_request", visitor: hashClientId(raw), page: 3, pageChars: pageText.length, outcome: "answered" });
    expect(line).not.toContain("Secret");
    expect(line).not.toContain(raw);
  });
});
