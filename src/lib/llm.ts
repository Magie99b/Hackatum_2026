import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type ThinkingConfig,
} from "@google/genai";
import type { UIMessage } from "ai";

/**
 * All model settings live here. Change the model in ONE place
 * (or set GEMINI_MODEL in .env.local).
 * Tested 2026-11-28: gemini-3.5-flash-lite was fastest (~0.7 s to first words) and has
 * the most generous free-tier limits. gemini-3.5-flash also works (~1-2 s).
 * gemini-2.5-flash is no longer offered to new API keys; gemini-3.8-flash and
 * gemini-3.1-flash-lite were often overloaded (503).
 */
export const PATIENT_MODEL_ID = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";

/** Reuse the same fast, cheap Gemini model for post-interview scoring. */
export const SCORING_MODEL_ID = process.env.SCORING_MODEL ?? PATIENT_MODEL_ID;

/**
 * On Gemini, thinking tokens count against this limit, so it must leave room
 * for them. Reply length is kept short by the prompt rules, not by this cap.
 */
export const PATIENT_MAX_OUTPUT_TOKENS = 1024;

/** Room for thinking tokens plus the JSON (one entry per fact, ~30 facts per case). */
export const SCORING_MAX_OUTPUT_TOKENS = 4096;

/** Upper bound on conversation length sent to the API, to cap cost per request. */
export const MAX_MESSAGES = 80;

export const hasApiKey = () => Boolean(process.env.GEMINI_API_KEY);

let client: GoogleGenAI | undefined;

/** One shared client per server process. The key is only ever read on the server. */
export function gemini(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

/**
 * Chat-level config. The system prompt is identical on every turn, which lets
 * Gemini's implicit caching reuse it once it is long enough.
 */
export function patientConfig(systemInstruction: string, abortSignal: AbortSignal): GenerateContentConfig {
  return {
    systemInstruction,
    maxOutputTokens: PATIENT_MAX_OUTPUT_TOKENS,
    thinkingConfig: thinkingConfigFor(PATIENT_MODEL_ID),
    // Stops the request when the student presses stop or interrupts.
    abortSignal,
    // The SDK default retries up to 5 times with up to 60 s between tries, so an
    // overloaded model looked like a frozen chat for minutes. Fail fast instead.
    httpOptions: {
      timeout: 30_000,
      retryOptions: { attempts: 2, maxDelay: 2 },
    },
  };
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
 * Role-play doesn't need reasoning, and thinking delays the first word.
 * Gemini 2.5: budget 0 turns thinking off. Gemini 3+: use the lowest level the
 * model accepts (gemini-3.8-flash rejects MINIMAL, so it gets LOW).
 */
function thinkingConfigFor(model: string): ThinkingConfig {
  if (model.startsWith("gemini-2.5")) return { thinkingBudget: 0 };
  if (model.startsWith("gemini-3.8")) return { thinkingLevel: ThinkingLevel.LOW };
  return { thinkingLevel: ThinkingLevel.MINIMAL };
}

/**
 * Converts the browser's chat messages into Gemini's format:
 * everything except the last message becomes `history`, the last student
 * message is what we send with sendMessageStream.
 *
 * Gemini requires history to alternate user/model, so empty messages
 * (a reply interrupted before its first word) are dropped and consecutive
 * messages from the same side are merged (the student may send twice in a row
 * after interrupting).
 */
export function toGeminiChat(messages: UIMessage[]): { history: Content[]; message: string } | null {
  const turns: Content[] = [];
  for (const m of messages) {
    const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim();
    if (!text) continue;
    const role = m.role === "assistant" ? "model" : "user";
    const previous = turns.at(-1);
    if (previous?.role === role) previous.parts!.push({ text });
    else turns.push({ role, parts: [{ text }] });
  }

  const last = turns.pop();
  if (!last || last.role !== "user") return null;
  const message = last.parts!.map((p) => p.text).join("\n");
  return { history: turns, message };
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
