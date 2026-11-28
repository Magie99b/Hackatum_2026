import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";

/**
 * All model settings live here. Change the model in ONE place.
 * Haiku is the fast, cheap default for development and the live chat.
 */
export const PATIENT_MODEL_ID = process.env.PATIENT_MODEL ?? "claude-haiku-5-5";

export const patientModel = () => anthropic(PATIENT_MODEL_ID);

/** Real patients answer briefly; this also caps cost per turn. */
export const PATIENT_MAX_OUTPUT_TOKENS = 300;

/** Upper bound on conversation length sent to the API, to cap cost per request. */
export const MAX_MESSAGES = 80;

/**
 * Low effort with thinking off keeps the first words appearing fast.
 * A role-play reply doesn't benefit from deliberate reasoning.
 */
export const patientProviderOptions = {
  anthropic: {
    effort: "low",
    thinking: { type: "disabled" },
  } satisfies AnthropicLanguageModelOptions,
};

/** The static system prompt is the same on every turn, so cache it. */
export const cacheBreakpoint = {
  anthropic: { cacheControl: { type: "ephemeral" as const } },
};

/** MOCK_AI=true: canned replies, no API calls, no cost. */
export const isMockMode = () => process.env.MOCK_AI === "true";

/** Reuse the same fast, cheap model for post-interview history scoring. */
export const scoringModel = patientModel;
export const SCORING_MAX_OUTPUT_TOKENS = 1800;
export const scoringProviderOptions = patientProviderOptions;
