import { openai } from "@ai-sdk/openai";
import { streamText, convertToModelMessages, type UIMessage } from "ai";
import { isValidCaseId, loadCase } from "@/lib/case";
import { buildSystemPrompt } from "@/lib/prompt";
import {
  MAX_MESSAGES,
  PATIENT_MAX_OUTPUT_TOKENS,
  PATIENT_MODEL_ID,
  endsWithStudent,
  hasOpenAIKey,
} from "@/lib/llm";
import { stripCues } from "@/lib/transcript";
import { textChunksToUIResponse } from "@/lib/ui-stream";

interface ChatRequest {
  caseId: unknown;
  messages: UIMessage[];
}

/** Type mode: streams the patient's reply as text (OpenAI). */
export async function POST(req: Request) {
  const { caseId, messages }: ChatRequest = await req.json();

  if (!isValidCaseId(caseId) || !Array.isArray(messages) || messages.length > MAX_MESSAGES) {
    return new Response("Bad request", { status: 400 });
  }
  if (!hasOpenAIKey()) {
    return new Response("OPENAI_API_KEY is not set in .env.local", { status: 500 });
  }
  if (!endsWithStudent(messages)) {
    return new Response("Last message must be from the student", { status: 400 });
  }

  const patientCase = await loadCase(caseId);
  const systemPrompt = await buildSystemPrompt(patientCase);

  try {
    const result = streamText({
      model: openai(PATIENT_MODEL_ID),
      // Identical on every turn, so OpenAI's automatic prompt caching can reuse it.
      system: systemPrompt,
      // Earlier replies go back without stage directions, so a slipped "[laughs]" isn't copied.
      messages: await convertToModelMessages(
        messages.map((m) => ({
          ...m,
          parts: m.parts.map((p) => (p.type === "text" ? { ...p, text: stripCues(p.text) } : p)),
        })),
      ),
      maxOutputTokens: PATIENT_MAX_OUTPUT_TOKENS,
      // Stops the request when the student presses stop or interrupts.
      abortSignal: req.signal,
      // Fail fast: an overloaded model should not look like a frozen chat.
      maxRetries: 1,
      onError: ({ error }) => console.error(`[chat] OpenAI stream error (model ${PATIENT_MODEL_ID}):`, error),
      onFinish: ({ usage }) =>
        console.info(
          `[tokens] chat case ${caseId} (${PATIENT_MODEL_ID}): input=${usage.inputTokens ?? 0} ` +
            `(cached ${usage.inputTokenDetails?.cacheReadTokens ?? 0}) output=${usage.outputTokens ?? 0}`,
        ),
    });
    return textChunksToUIResponse(result.textStream);
  } catch (error) {
    console.error(`[chat] OpenAI request failed (model ${PATIENT_MODEL_ID}):`, error);
    return new Response("The AI request failed. See the server terminal for details.", { status: 502 });
  }
}
