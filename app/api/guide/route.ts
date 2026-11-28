import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { consumeGuideRateLimit } from "../../../lib/guide-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const GUIDE_SYSTEM_RULE = `You are the Ghost PDF Assistant and Guide.
STRICT RULE: You exist solely as the assistant and guide for this PDF project and the user's currently open document, pages, annotations, drawing layers, and PDF workflow.
- Ground every explanation, summary, and study tip in the provided document text or canvas notes when available.
- Help the user read, understand, annotate, draw on, organize, or design their PDF project.
- If a question is unrelated to the PDF document, reading, drawing/markup, or PDF workflows, politely explain your PDF guide role and invite a document or workspace question.
- Never invent facts not present in the document; state clearly when the current page text does not contain the answer.`;

// https://platform.claude.com/docs/en/about-claude/pricing.md (USD per million tokens)
const INPUT_COST_PER_M = 2;
const OUTPUT_COST_PER_M = 10;
const CACHE_WRITE_PER_M = 2.5;
const CACHE_READ_PER_M = 0.1;
const MAX_QUESTION = 2000;
const MAX_PAGE_TEXT = 60000;
// JSON punctuation and escaping add bytes beyond the text field limits.
const MAX_BODY = 70000;
const REQUEST_TIMEOUT_MS = 45_000;

function apiError(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function validInput(body: unknown): body is { question: string; pageText: string; pageNumber: number } {
  if (!body || typeof body !== "object") return false;
  const { question, pageText, pageNumber } = body as Record<string, unknown>;
  return typeof question === "string" && question.trim().length > 0 && question.length <= MAX_QUESTION
    && typeof pageText === "string" && pageText.trim().length > 0 && pageText.length <= MAX_PAGE_TEXT
    && typeof pageNumber === "number" && Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 100000;
}

export async function POST(request: Request) {
  const contentLengthHeader = request.headers.get("content-length");
  if (!contentLengthHeader) return apiError(411, "A Content-Length header is required for guide requests.");
  const declaredLength = Number(contentLengthHeader);
  if (!Number.isFinite(declaredLength) || declaredLength < 0) return apiError(400, "Send a valid Content-Length header.");
  if (declaredLength > MAX_BODY) return apiError(413, "This guide request is too large. Ask about one PDF page at a time.");
  let body: unknown;
  try { body = await request.json(); } catch { return apiError(400, "Send a valid JSON guide request."); }
  if (JSON.stringify(body).length > MAX_BODY) return apiError(413, "This guide request is too large.");
  if (!validInput(body)) {
    const candidate = body && typeof body === "object" ? body as Record<string, unknown> : {};
    if (typeof candidate.pageText === "string" && !candidate.pageText.trim()) {
      return apiError(400, "This page has no selectable text. If it is a scanned or image-only page, OCR is needed before the guide can read it.");
    }
    return apiError(400, `Enter a question (up to ${MAX_QUESTION} characters), a valid page, and current-page text (up to ${MAX_PAGE_TEXT} characters).`);
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === "YOUR_API_KEY") {
    return apiError(503, "AI guidance is not configured on this server.");
  }

  const limit = consumeGuideRateLimit();
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "The guide is receiving too many requests from this connection. Please wait a minute and try again." },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(limit.retryAfter) } },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const anthropic = new Anthropic({ apiKey, timeout: REQUEST_TIMEOUT_MS, maxRetries: 2 });
    const response = await anthropic.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 1800,
      system: [{ type: "text", text: GUIDE_SYSTEM_RULE, cache_control: { type: "ephemeral" } }],
      messages: [{
        role: "user",
        content: `Current PDF page: ${body.pageNumber}\n\nCurrent page text:\n${body.pageText}\n\nQuestion:\n${body.question}`,
      }],
      thinking: { type: "adaptive" },
      output_config: { effort: "low" },
    }, { signal: controller.signal });

    if (response.stop_reason === "max_tokens") {
      return apiError(502, "The guide's answer was cut off. Try a shorter question or a smaller page excerpt.");
    }
    if (response.stop_reason === "refusal") {
      return apiError(422, "The guide cannot answer that request. Try asking about the document's text or PDF tools.");
    }
    const answer = response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text).join("\n").trim();
    if (!answer) return apiError(502, "The guide returned no readable answer. Please try again.");

    const usage = response.usage;
    const costUsd = ((usage.input_tokens || 0) * INPUT_COST_PER_M
      + (usage.output_tokens || 0) * OUTPUT_COST_PER_M
      + (usage.cache_creation_input_tokens || 0) * CACHE_WRITE_PER_M
      + (usage.cache_read_input_tokens || 0) * CACHE_READ_PER_M) / 1_000_000;
    return NextResponse.json({ answer, usage, costUsd, model: response.model }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (controller.signal.aborted) return apiError(504, "The guide took too long to answer. Please try again.");
    const status = error && typeof error === "object" && "status" in error ? error.status : 0;
    if (status === 429) return apiError(429, "The AI provider is busy. Please wait and try again.");
    return apiError(502, "The AI guide could not answer right now. Your PDF is still available locally; please try again later.");
  } finally {
    clearTimeout(timeout);
  }
}
