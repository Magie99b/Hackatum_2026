import type { GenerateContentResponse } from "@google/genai";
import { openai } from "@ai-sdk/openai";
import { streamText, convertToModelMessages, type UIMessage } from "ai";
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
  provider?: unknown;
}

export async function POST(req: Request) {
  const { caseId, messages, provider }: ChatRequest = await req.json();
  const useOpenAI = provider === "openai";

  if (!isValidCaseId(caseId) || !Array.isArray(messages) || messages.length > MAX_MESSAGES) {
    return new Response("Bad request", { status: 400 });
  }

  if (useOpenAI ? !process.env.OPENAI_API_KEY : !hasApiKey()) {
    return new Response(`${useOpenAI ? "OPENAI" : "GEMINI"}_API_KEY is not set in .env.local`, { status: 500 });
  }

  const chatInput = toGeminiChat(messages);
  if (!chatInput) return new Response("Last message must be from the student", { status: 400 });

  const patientCase = await loadCase(caseId);
  const systemPrompt = await buildSystemPrompt(patientCase);

  if (useOpenAI) {
    try {
      const result = streamText({
        model: openai("gpt-4o-mini"),
        system: systemPrompt,
        messages: await convertToModelMessages(messages),
        abortSignal: req.signal,
        onError: ({ error }) => console.error("[chat] OpenAI stream error:", error),
        onFinish: ({ usage }) => console.log(`[chat] case ${caseId} openai usage:`, usage),
      });
      return textChunksToUIResponse(result.textStream);
    } catch (error) {
      console.error("[chat] OpenAI request failed:", error);
      return new Response("The AI request failed. See the server terminal for details.", { status: 502 });
    }
  }

  // Gemini path (unchanged)
  const chat = gemini().chats.create({
    model: PATIENT_MODEL_ID,
    history: chatInput.history,
    config: patientConfig(systemPrompt, req.signal),
  });

  try {
    const response = await chat.sendMessageStream({ message: chatInput.message });
    return textChunksToUIResponse(textOf(response, `chat case ${caseId}`));
  } catch (error) {
    console.error(`[chat] Gemini request failed (model ${PATIENT_MODEL_ID}):`, error);
    return new Response("The AI request failed. See the server terminal for details.", { status: 502 });
  }
}

async function* textOf(response: AsyncGenerator<GenerateContentResponse>, label: string) {
  let gotText = false;
  let last: GenerateContentResponse | undefined;
  let usage: GenerateContentResponse["usageMetadata"];
  try {
    for await (const chunk of response) {
      last = chunk;
      if (chunk.usageMetadata) usage = chunk.usageMetadata;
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