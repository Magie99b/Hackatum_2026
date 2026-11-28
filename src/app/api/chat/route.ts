import type { GenerateContentResponse } from "@google/genai";
import type { UIMessage } from "ai";
import { isValidCaseId, loadCase } from "@/lib/case";
import { buildSystemPrompt } from "@/lib/prompt";
import {
  MAX_MESSAGES,
  PATIENT_MODEL_ID,
  gemini,
  hasApiKey,
  logUsage,
  patientConfig,
  toGeminiChat,
} from "@/lib/llm";
import { textChunksToUIResponse } from "@/lib/ui-stream";

interface ChatRequest {
  caseId: unknown;
  messages: UIMessage[];
}

export async function POST(req: Request) {
  const { caseId, messages }: ChatRequest = await req.json();

  if (!isValidCaseId(caseId) || !Array.isArray(messages) || messages.length > MAX_MESSAGES) {
    return new Response("Bad request", { status: 400 });
  }

  if (!hasApiKey()) {
    return new Response("GEMINI_API_KEY is not set in .env.local", { status: 500 });
  }

  const chatInput = toGeminiChat(messages);
  if (!chatInput) return new Response("Last message must be from the student", { status: 400 });

  const patientCase = await loadCase(caseId);
  const systemPrompt = await buildSystemPrompt(patientCase);

  // One AI call per turn. The chat object only lives for this request:
  // the browser sends the whole conversation each time, so we rebuild it from `history`.
  const chat = gemini().chats.create({
    model: PATIENT_MODEL_ID,
    history: chatInput.history,
    config: patientConfig(systemPrompt, req.signal),
  });

  try {
    const response = await chat.sendMessageStream({ message: chatInput.message });
    return textChunksToUIResponse(textOf(response, `chat case ${caseId}`));
  } catch (error) {
    // Errors before the first chunk (wrong model name, invalid key, quota) land here.
    console.error(`[chat] Gemini request failed (model ${PATIENT_MODEL_ID}):`, error);
    return new Response("The AI request failed. See the server terminal for details.", { status: 502 });
  }
}

/**
 * Yields the text of each streamed chunk, prints the token usage when the reply
 * ends (or is interrupted), and logs why a reply came back empty (e.g. a safety block).
 */
async function* textOf(response: AsyncGenerator<GenerateContentResponse>, label: string) {
  let gotText = false;
  let last: GenerateContentResponse | undefined;
  let usage: GenerateContentResponse["usageMetadata"];
  try {
    for await (const chunk of response) {
      last = chunk;
      if (chunk.usageMetadata) usage = chunk.usageMetadata; // the final chunk carries the totals
      const text = chunk.text;
      if (text) {
        gotText = true;
        yield text;
      }
    }
  } finally {
    logUsage(label, PATIENT_MODEL_ID, usage);
  }
  if (!gotText) {
    console.warn("[chat] empty reply, finishReason:", last?.candidates?.[0]?.finishReason, last?.promptFeedback);
  }
}
