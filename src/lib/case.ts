import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/**
 * The case card is the contract between UI, prompt, data and scoring.
 * Changes to these types must be agreed by the team (see CLAUDE.md).
 */

export type HistoryCategory =
  | "presenting_complaint"
  | "ideas_concerns_expectations"
  | "past_medical_history"
  | "medication"
  | "allergies"
  | "family_history"
  | "social_history"
  | "systems_review";

export interface CaseFact {
  /** Stable id, used later by the history checklist and evals. */
  id: string;
  category: HistoryCategory;
  /** The fact itself, written plainly. The patient rephrases it in its own words. */
  text: string;
  /** Revealed only when the student asks very specifically. */
  hidden?: boolean;
  /** Marks key facts that are scored in the post-interview history checklist. */
  important?: boolean;
}

export interface RubricCriterion {
  id: string;
  framework: string;
  name: string;
  description: string;
  maxScore: number;
}

export interface Rubric {
  id: string;
  name: string;
  description: string;
  criteria: RubricCriterion[];
}

export interface CaseCard {
  /** Positive integer. The file is data/cases/<id>.json. Numbers keep the diagnosis out of URLs. */
  id: number;
  /** Neutral title shown to the student. Must not give away the diagnosis. */
  title: string;
  /** Where and why the encounter takes place. */
  setting: string;
  /** File name (without .txt) in data/personalities/. */
  personality: string;
  /** Optional rubric file name (without .json) in data/rubrics/. Defaults to "default". */
  rubric?: string;
  /** True when the case involves breaking bad news (emphasises SPIKES & NURSE). */
  badNews?: boolean;
  /** Optional OpenAI voice for this patient; overrides the personality file's "voice:" line. */
  voice?: string;
  /** Optional delivery instructions for the voice; overrides the personality file's "voice-style:" line. */
  voiceStyle?: string;
  patient: {
    name: string;
    age: number;
    sex: "female" | "male" | "other";
    occupation?: string;
  };
  /** Short background: job, family, habits. Gives the patient a life beyond the symptoms. */
  lifeStory: string;
  /** What the patient naturally says first about why they came. */
  openingComplaint: string;
  facts: CaseFact[];
  diagnosis: {
    name: string;
    /** Optional ICD-11 code. Fill in only when verified. */
    icd11?: string;
  };
  /**
   * Differential table: the true diagnosis plus ~10 plausible wrong ones. These are
   * the answer options, and the basis of the diagnostic path (src/lib/automaton.ts).
   */
  differentials: Differential[];
}

export interface Differential {
  diagnosis: string;
  /** Set on exactly one entry: the true diagnosis (same name as `diagnosis.name`). */
  correct?: boolean;
  /** Fact IDs that point towards this diagnosis. */
  supports: string[];
  /** Fact IDs that make this diagnosis unlikely enough to drop it. Empty for the true diagnosis. */
  rulesOut: string[];
}

/**
 * Checks that the differential table can drive the diagnostic path.
 * Returns a list of problems; empty means the table is usable.
 */
export function differentialProblems(c: CaseCard): string[] {
  if (!Array.isArray(c.differentials) || c.differentials.some((d) => typeof d !== "object" || d === null)) {
    return ["differentials must be a list of { diagnosis, supports, rulesOut } objects"];
  }
  const problems: string[] = [];
  const factIds = new Set(c.facts.map((f) => f.id));
  const correct = c.differentials.filter((d) => d.correct);
  if (correct.length !== 1) problems.push(`exactly one differential must be correct, found ${correct.length}`);
  else if (correct[0].diagnosis !== c.diagnosis.name) {
    problems.push(`correct differential "${correct[0].diagnosis}" differs from diagnosis.name "${c.diagnosis.name}"`);
  }
  const names = new Set<string>();
  for (const d of c.differentials) {
    if (names.has(d.diagnosis)) problems.push(`duplicate diagnosis "${d.diagnosis}"`);
    names.add(d.diagnosis);
    for (const id of [...d.supports, ...d.rulesOut]) {
      if (!factIds.has(id)) problems.push(`${d.diagnosis}: unknown fact id "${id}"`);
    }
    for (const id of d.supports) {
      if (d.rulesOut.includes(id)) problems.push(`${d.diagnosis}: fact "${id}" both supports and rules it out`);
    }
    if (d.correct && d.rulesOut.length > 0) problems.push(`${d.diagnosis}: the true diagnosis must not be ruled out`);
    // Without a rule-out fact, the student could never exclude it, so the path has no end.
    if (!d.correct && d.rulesOut.length === 0) problems.push(`${d.diagnosis}: no fact rules it out`);
  }
  return problems;
}

/** What the browser may see. No facts, no diagnosis. */
export interface CaseSummary {
  id: number;
  title: string;
  setting: string;
  patient: CaseCard["patient"];
}

const DATA_DIR = path.join(process.cwd(), "data");
const CASES_DIR = path.join(DATA_DIR, "cases");
const PERSONALITIES_DIR = path.join(DATA_DIR, "personalities");
const RUBRICS_DIR = path.join(DATA_DIR, "rubrics");

// Personality and rubric names are plain slugs (no path traversal).
const SAFE_ID = /^[a-z0-9-]+$/;

export function isValidId(id: unknown): id is string {
  return typeof id === "string" && SAFE_ID.test(id);
}

/** Case ids come from the browser, so only accept positive integers. */
export function isValidCaseId(id: unknown): id is number {
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0;
}

/** Parses a case id from a URL parameter ("3" → 3). Returns null for anything else. */
export function parseCaseId(value: unknown): number | null {
  return typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

export async function loadCase(id: number): Promise<CaseCard> {
  if (!isValidCaseId(id)) throw new Error(`Invalid case id: ${id}`);
  const raw = await readFile(path.join(CASES_DIR, `${id}.json`), "utf8");
  const c = JSON.parse(raw) as CaseCard;
  // Catches copy-paste mistakes when a new case file is created from an old one.
  if (c.id !== id) throw new Error(`Case file ${id}.json has id ${JSON.stringify(c.id)}`);
  const problems = differentialProblems(c);
  if (problems.length > 0) throw new Error(`Case ${id}: ${problems.join("; ")}`);
  return c;
}

export async function loadPersonality(id: string): Promise<string> {
  if (!isValidId(id)) throw new Error(`Invalid personality id: ${id}`);
  return readFile(path.join(PERSONALITIES_DIR, `${id}.txt`), "utf8");
}

/** The personality file split into the prompt text and its optional voice settings. */
export interface PersonalityProfile {
  /** The text that goes into the chat prompt (voice lines removed). */
  prompt: string;
  /** OpenAI TTS voice name, from a "voice: <name>" line in the personality file. */
  voice?: string;
  /** Optional delivery instructions, from a "voice-style: <text>" line. */
  voiceStyle?: string;
}

/**
 * Reads data/personalities/<id>.txt. Lines of the form
 *   voice: onyx
 *   voice-style: Speak slowly, in a tired and worried tone.
 * are taken out of the prompt text and returned separately, so the chat model
 * never sees them and no prompt tokens are spent on them.
 */
export async function loadPersonalityProfile(id: string): Promise<PersonalityProfile> {
  const raw = (await loadPersonality(id)).replace(/\r\n/g, "\n");
  let voice: string | undefined;
  let voiceStyle: string | undefined;
  const body: string[] = [];
  for (const line of raw.split("\n")) {
    const m = /^(voice|voice-style)\s*:\s*(.+)$/i.exec(line.trim());
    if (!m) {
      body.push(line);
    } else if (m[1].toLowerCase() === "voice") {
      voice = m[2].trim().toLowerCase();
    } else {
      voiceStyle = m[2].trim();
    }
  }
  return { prompt: body.join("\n").trim(), voice, voiceStyle };
}

export async function loadRubric(id = "default"): Promise<Rubric> {
  if (!isValidId(id)) throw new Error(`Invalid rubric id: ${id}`);
  const raw = await readFile(path.join(RUBRICS_DIR, `${id}.json`), "utf8");
  return JSON.parse(raw) as Rubric;
}

export async function listCases(): Promise<CaseSummary[]> {
  const ids = (await readdir(CASES_DIR))
    .map((f) => /^(\d+)\.json$/.exec(f)?.[1])
    .filter((id): id is string => id !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
  // A broken case is left off the list (and logged) instead of breaking the start page.
  const cases = await Promise.all(
    ids.map((id) =>
      loadCase(id).catch((err) => {
        console.error(String(err));
        return null;
      }),
    ),
  );
  return cases.filter((c): c is CaseCard => c !== null).map(toSummary);
}

export function toSummary(c: CaseCard): CaseSummary {
  return { id: c.id, title: c.title, setting: c.setting, patient: c.patient };
}
