import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";

export const GUIDE_SYSTEM_RULE = `You are the Ghost PDF Assistant and Guide.
STRICT RULE: You exist solely as the assistant and guide for this PDF project and the user's currently open document, pages, annotations, drawing layers, and PDF workflow.
- Ground every explanation, summary, and study tip in the provided document text or canvas notes when available.
- Help the user read, understand, annotate, draw on, organize, or design their PDF project.
- If a question is unrelated to the PDF document, reading, drawing/markup, or PDF workflows, politely explain that your role is strictly to be the assistant and guide for this PDF project, and invite them to ask about their document or workspace tools.
- Never invent facts not present in the document; state clearly when the current page text does not contain the answer.`;

// Published Claude Sonnet 5.5 rates ($ per million tokens) for real usage & cost accounting
const INPUT_COST_PER_M = 3.0;
const OUTPUT_COST_PER_M = 15.0;
const CACHE_READ_PER_M = 0.3;

function buildLocalGuideReply(question: string, documentText: string, noteSummary?: string): string {
  const q = question.trim().toLowerCase();
  const cleanText = documentText.trim();
  const hasDoc = cleanText.length > 0;

  const excerpt = hasDoc
    ? cleanText.slice(0, 420) + (cleanText.length > 420 ? "…" : "")
    : "Sample page (“A little room to think — Start with what matters. Read slowly. Mark a thought. Give an idea a shape.”)";

  if (q.includes("summary") || q.includes("summarize") || q.includes("key point") || q.includes("explain")) {
    return [
      "Ghost PDF Guide (PDF Project Assistant):",
      `• Grounded in your current page: ${excerpt}`,
      noteSummary ? `• Your Studio markup on this page: ${noteSummary}` : "• Studio tip: Switch to Draw or Design mode to highlight key lines with the Procreate-style brush or add text callouts.",
      "• Rule reminder: I am dedicated exclusively to guiding you through your PDF document, annotations, and workspace tools."
    ].join("\n");
  }

  if (q.includes("draw") || q.includes("procreate") || q.includes("brush") || q.includes("tool") || q.includes("pwa") || q.includes("install")) {
    return [
      "Ghost PDF Studio Guide:",
      "• Drawing Studio: Select Draw mode to use Pen, Highlighter, or Eraser. Use the Procreate-style sliders to adjust brush size (1–36 pt) and opacity (10–100%), plus Undo/Redo.",
      "• Design Layer: Add structured text notes directly onto the canvas.",
      "• Installable Web App: Use the 'Ready to install' banner at the top to install Ghost PDF on your device."
    ].join("\n");
  }

  return [
    "Ghost PDF Guide (PDF Project Assistant):",
    hasDoc
      ? `Based on the current PDF page ("${excerpt}"), here is how to approach "${question.trim()}": focus on the main heading and supporting clauses on this page, and mark key passages using the Draw highlighter.`
      : `You are viewing the built-in studio canvas (${excerpt}). Open any PDF file to ground answers in your own pages, or ask me how to use the Read, Draw, and Design tools for your PDF project.`,
    noteSummary ? `Active page annotations: ${noteSummary}` : ""
  ].filter(Boolean).join("\n\n");
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      question?: string;
      documentText?: string;
      noteSummary?: string;
    };
    const question = (body.question ?? "").trim();
    const documentText = (body.documentText ?? "").trim().slice(0, 12000);
    const noteSummary = (body.noteSummary ?? "").trim().slice(0, 1000);

    if (!question) {
      return NextResponse.json(
        { error: "Please enter a question about your PDF or workspace." },
        { status: 400 }
      );
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey || apiKey === "YOUR_API_KEY") {
      return NextResponse.json({
        answer: buildLocalGuideReply(question, documentText, noteSummary),
        mode: "local-guide",
        rule: "Assistant & Guide strictly for the Ghost PDF project",
        usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cost_usd: 0 }
      });
    }

    const client = new Anthropic({ apiKey });
    const stream = client.messages.stream({
      model: "claude-sonnet-5-5",
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      system: [
        {
          type: "text",
          text: GUIDE_SYSTEM_RULE,
          cache_control: { type: "ephemeral" }
        }
      ],
      messages: [
        {
          role: "user",
          content: `Current PDF Page Text:\n${documentText || "(No external PDF text extracted yet; user is on the Ghost PDF starter canvas.)"}\n\nUser Annotations on Page:\n${noteSummary || "(None)"}\n\nUser Question:\n${question}`
        }
      ]
    });

    const response = await stream.finalMessage();

    if (response.stop_reason === "refusal") {
      return NextResponse.json({
        answer: "I can only assist with safe questions related to your PDF document and workspace. Please try another question about your PDF.",
        mode: "claude-sonnet-5-5"
      });
    }

    const textBlocks = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();

    const suffix =
      response.stop_reason === "max_tokens"
        ? "\n\n[Note: The response reached the length limit. Ask a follow-up question for more detail.]"
        : "";

    const inputTokens = response.usage?.input_tokens ?? 0;
    const outputTokens = response.usage?.output_tokens ?? 0;
    const cacheReadTokens =
      (response.usage as { cache_read_input_tokens?: number } | undefined)?.cache_read_input_tokens ?? 0;
    const costUsd = Number(
      (
        (inputTokens * INPUT_COST_PER_M +
          outputTokens * OUTPUT_COST_PER_M +
          cacheReadTokens * CACHE_READ_PER_M) /
        1_000_000
      ).toFixed(6)
    );

    return NextResponse.json({
      answer: (textBlocks || buildLocalGuideReply(question, documentText, noteSummary)) + suffix,
      mode: "claude-sonnet-5-5",
      rule: "Assistant & Guide strictly for the Ghost PDF project",
      usage: {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cache_read_input_tokens: cacheReadTokens,
        cost_usd: costUsd
      }
    });
  } catch {
    return NextResponse.json(
      {
        error: "The PDF guide could not process that request right now. Please try again."
      },
      { status: 500 }
    );
  }
}
