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
  /** Plausible wrong answers shown alongside the true diagnosis. */
  differentials: string[];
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
  return c;
}

export async function loadPersonality(id: string): Promise<string> {
  if (!isValidId(id)) throw new Error(`Invalid personality id: ${id}`);
  return readFile(path.join(PERSONALITIES_DIR, `${id}.txt`), "utf8");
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
  const cases = await Promise.all(ids.map(loadCase));
  return cases.map(toSummary);
}

export function toSummary(c: CaseCard): CaseSummary {
  return { id: c.id, title: c.title, setting: c.setting, patient: c.patient };
}
