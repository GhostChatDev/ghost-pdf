import { createHash } from "node:crypto";

// One log line per guide question. It never holds the page text or the question:
// only a one-way hash of the visitor id, the page number, how long the page text was, and the outcome.
export const hashClientId = (clientId: string) => createHash("sha256").update(clientId).digest("hex");

export type GuideLogEntry = {
  event: "guide_request";
  visitor: string;
  page: number;
  pageChars: number;
  outcome: "answered" | "failed" | "over_limit";
};

export function guideLogEntry(clientId: string, pageNumber: number, pageText: string, outcome: GuideLogEntry["outcome"]): GuideLogEntry {
  return { event: "guide_request", visitor: hashClientId(clientId), page: pageNumber, pageChars: pageText.length, outcome };
}

export function logGuideRequest(clientId: string, pageNumber: number, pageText: string, outcome: GuideLogEntry["outcome"]) {
  console.info(JSON.stringify(guideLogEntry(clientId, pageNumber, pageText, outcome)));
}
