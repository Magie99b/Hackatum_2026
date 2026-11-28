import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type ThinkingConfig,
} from "@google/genai";
import type { UIMessage } from "ai";

/**
 * All model settings live here. Change a model in ONE place (or in .env.local).
 *
 * The patient (Type mode) runs on OpenAI; post-interview scoring stays on Gemini.
 */
export const PATIENT_MODEL_ID = process.env.OPENAI_CHAT_MODEL ?? "gpt-4o-mini";

/**
 * Gemini model for scoring. Tested 2026-11-28: gemini-3.5-flash-lite was fast and has the
 * most generous free-tier limits. gemini-2.5-flash is no longer offered to new API keys;
 * gemini-3.8-flash and gemini-3.1-flash-lite were often overloaded (503).
 */
export const SCORING_MODEL_ID = process.env.SCORING_MODEL ?? "gemini-3.5-flash-lite";

/** Talk mode: OpenAI's full-duplex voice model, and the Realtime model used when it fails. */
export const LIVE_MODEL_ID = process.env.OPENAI_LIVE_MODEL ?? "gpt-live-1";
export const LIVE_FALLBACK_MODEL_ID = process.env.OPENAI_LIVE_FALLBACK_MODEL ?? "gpt-realtime-2.1-mini";

/** Writes down what the student says in the Realtime fallback (GPT-Live transcribes on its own). */
export const TRANSCRIBE_MODEL_ID = process.env.OPENAI_TRANSCRIBE_MODEL ?? "gpt-4o-mini-transcribe";

/** Caps one patient reply. Reply length is kept short by the prompt rules, not by this cap. */
export const PATIENT_MAX_OUTPUT_TOKENS = 1024;

/** Room for thinking tokens plus the JSON (one entry per fact, ~30 facts per case). */
export const SCORING_MAX_OUTPUT_TOKENS = 4096;

/** Upper bound on conversation length sent to the API, to cap cost per request. */
export const MAX_MESSAGES = 80;

export const hasOpenAIKey = () => Boolean(process.env.OPENAI_API_KEY);

/** Scoring needs a Gemini key; without one, scoring uses its keyword fallback. */
export const hasApiKey = () => Boolean(process.env.GEMINI_API_KEY);

let client: GoogleGenAI | undefined;

/** One shared Gemini client (scoring only) per server process. The key is only ever read on the server. */
export function gemini(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

/** Config for post-interview fact & communication scoring as structured JSON. */
export function scoringConfig(systemInstruction: string, responseJsonSchema: object): GenerateContentConfig {
  return {
    systemInstruction,
    maxOutputTokens: SCORING_MAX_OUTPUT_TOKENS,
    responseMimeType: "application/json",
    // A schema guarantees valid JSON in the expected shape; without it the model
    // occasionally wrote things like `"turn":,` and the whole answer was lost.
    responseJsonSchema,
    thinkingConfig: thinkingConfigFor(SCORING_MODEL_ID),
    httpOptions: {
      timeout: 30_000,
      retryOptions: { attempts: 2, maxDelay: 2 },
    },
  };
}

/**
 * Scoring needs little reasoning, and thinking costs time and tokens.
 * Gemini 2.5: budget 0 turns thinking off. Gemini 3+: use the lowest level the
 * model accepts (gemini-3.8-flash rejects MINIMAL, so it gets LOW).
 */
function thinkingConfigFor(model: string): ThinkingConfig {
  if (model.startsWith("gemini-2.5")) return { thinkingBudget: 0 };
  if (model.startsWith("gemini-3.8")) return { thinkingLevel: ThinkingLevel.LOW };
  return { thinkingLevel: ThinkingLevel.MINIMAL };
}

/** True when the conversation ends with a non-empty student message, i.e. there is something to answer. */
export function endsWithStudent(messages: UIMessage[]): boolean {
  const last = messages.filter((m) => m.parts.some((p) => p.type === "text" && p.text.trim())).at(-1);
  return last?.role === "user";
}

/** Prints the token usage of one Gemini call to the server console. */
export function logUsage(label: string, model: string, u: GenerateContentResponse["usageMetadata"]) {
  if (!u) {
    console.info(`[tokens] ${label} (${model}): no usage data (reply interrupted or blocked?)`);
    return;
  }
  console.info(
    `[tokens] ${label} (${model}): prompt=${u.promptTokenCount ?? 0} ` +
      `(cached ${u.cachedContentTokenCount ?? 0}) output=${u.candidatesTokenCount ?? 0} ` +
      `thinking=${u.thoughtsTokenCount ?? 0} total=${u.totalTokenCount ?? 0}`,
  );
}
