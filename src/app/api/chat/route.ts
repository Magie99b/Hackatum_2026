import { convertToModelMessages, createUIMessageStreamResponse, streamText, toUIMessageStream, type UIMessage } from "ai";
import { isValidId, loadCase } from "@/lib/case";
import { buildSystemPrompt } from "@/lib/prompt";
import {
  MAX_MESSAGES,
  PATIENT_MAX_OUTPUT_TOKENS,
  cacheBreakpoint,
  isMockMode,
  patientModel,
  patientProviderOptions,
} from "@/lib/llm";
import { mockPatientResponse } from "@/lib/mock";

interface ChatRequest {
  caseId: unknown;
  messages: UIMessage[];
}

export async function POST(req: Request) {
  const { caseId, messages }: ChatRequest = await req.json();

  if (!isValidId(caseId) || !Array.isArray(messages) || messages.length > MAX_MESSAGES) {
    return new Response("Bad request", { status: 400 });
  }

  if (isMockMode()) {
    const turn = messages.filter((m) => m.role === "assistant").length;
    return mockPatientResponse(turn, req.signal);
  }

  // A reply interrupted before its first word leaves an empty message, which the API rejects.
  const nonEmpty = messages.filter((m) => m.parts.some((p) => p.type === "text" && p.text.trim()));

  const patientCase = await loadCase(caseId);
  const systemPrompt = await buildSystemPrompt(patientCase);

  // One AI call per turn. req.signal aborts the API call when the student
  // presses stop or interrupts, so we don't pay for tokens nobody reads.
  const result = streamText({
    model: patientModel(),
    messages: [
      { role: "system", content: systemPrompt, providerOptions: cacheBreakpoint },
      ...(await convertToModelMessages(nonEmpty)),
    ],
    maxOutputTokens: PATIENT_MAX_OUTPUT_TOKENS,
    providerOptions: patientProviderOptions,
    abortSignal: req.signal,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
