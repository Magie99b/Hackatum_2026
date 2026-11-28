import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadPersonalityProfile, type CaseCard } from "./case";
import type { TranscriptMessage } from "./scoring";

/** Which OpenAI voice API a Talk session runs on. */
export type VoiceApi = "live" | "realtime";

type AgeGroup = "child" | "teen" | "adult" | "older";

interface VoiceTable {
  ageGroups: { child: number; teen: number; adult: number };
  live: VoiceSet;
  realtime: VoiceSet;
}
interface VoiceSet {
  female: Record<AgeGroup, string>;
  male: Record<AgeGroup, string>;
  known: string[];
}

const VOICES_PATH = path.join(process.cwd(), "data", "voices.json");
const VOICE_RULES_PATH = path.join(process.cwd(), "data", "prompts", "voice-rules.txt");

/** Most messages of an earlier (typed or spoken) conversation carried into a new Talk session. */
const MAX_HISTORY_MESSAGES = 40;

function ageGroup(age: number, limits: VoiceTable["ageGroups"]): AgeGroup {
  if (age <= limits.child) return "child";
  if (age <= limits.teen) return "teen";
  if (age <= limits.adult) return "adult";
  return "older";
}

/** How the age should sound, as words the voice model can follow. */
function ageDescription(age: number, sex: string, group: AgeGroup): string {
  const person = sex === "female" ? (group === "child" ? "girl" : "woman") : group === "child" ? "boy" : "man";
  if (group === "child") return `You are a ${age}-year-old ${person}: sound like a young child, with a higher, lighter voice and simple words.`;
  if (group === "teen") return `You are a ${age}-year-old ${sex === "female" ? "girl" : "boy"}: sound like a teenager.`;
  if (group === "older") return `You are a ${age}-year-old ${person}: sound your age, a little slower and softer.`;
  return `You are a ${age}-year-old ${person}.`;
}

/**
 * The patient's voice and how it speaks, from sex and age (data/voices.json) plus the
 * personality's "voice-style:" line. A case's own `voice`/`voiceStyle` win when valid.
 * Chosen on the server only, never by the browser.
 */
export async function patientVoice(c: CaseCard, api: VoiceApi): Promise<{ voice: string; delivery: string }> {
  const [table, personality] = await Promise.all([
    readFile(VOICES_PATH, "utf8").then((raw) => JSON.parse(raw) as VoiceTable),
    loadPersonalityProfile(c.personality),
  ]);
  const set = table[api];
  const group = ageGroup(c.patient.age, table.ageGroups);
  const bySex = c.patient.sex === "female" ? set.female : set.male;

  const requested = c.voice?.trim().toLowerCase();
  const voice = requested && set.known.includes(requested) ? requested : bySex[group];

  const style = c.voiceStyle ?? personality.voiceStyle;
  const delivery = [ageDescription(c.patient.age, c.patient.sex, group), style].filter(Boolean).join(" ");
  return { voice, delivery };
}

/**
 * Voice-mode instructions: the usual system prompt, the spoken-conversation rules,
 * how to sound, and (when switching from typing to talking) the conversation so far.
 */
export async function voiceInstructions(
  systemPrompt: string,
  delivery: string,
  history: TranscriptMessage[],
): Promise<string> {
  const rules = (await readFile(VOICE_RULES_PATH, "utf8")).trim();
  const parts = [systemPrompt, "", rules, "", "# How you sound", delivery];
  const recent = history.slice(-MAX_HISTORY_MESSAGES);
  if (recent.length > 0) {
    parts.push(
      "",
      "# The conversation so far (continue it; don't repeat your opening)",
      ...recent.map((m) => `${m.role === "user" ? "Student" : "You"}: ${m.text}`),
    );
  }
  return parts.join("\n");
}
