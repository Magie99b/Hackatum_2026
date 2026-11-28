import type { CaseCard, Differential } from "./case";

/**
 * Diagnostic path ("automaton"): plain, deterministic code, no AI.
 *
 * State     = the set of facts the student has learned (order doesn't matter).
 * Candidate = a diagnosis from the differential table that no known fact rules out.
 * Goal      = only the true diagnosis is left.
 *
 * The path replays the student's facts in the order they came up, keeps the
 * ones that ruled something out, then continues with the facts that were never
 * asked, always taking the one that rules out the most remaining diagnoses.
 */

/** When each fact first came up: student turn number (1-based), or null if unknown. */
export type KnownFacts = Map<string, number | null>;

export interface PathStep {
  factId: string;
  factText: string;
  /** True when the fact came up in the conversation; false for a question the student never asked. */
  asked: boolean;
  turn: number | null;
  /** Diagnoses this fact drops from the remaining candidates. */
  rulesOut: string[];
}

export type Mistake =
  /** Right answer, and every other diagnosis was ruled out. */
  | "none"
  /** Right answer, but other diagnoses were still possible. */
  | "lucky-guess"
  /** Wrong answer that a fact the student already had rules out. */
  | "overlooked-fact"
  /** Wrong answer the student couldn't exclude, because they didn't ask enough. */
  | "missed-questions";

export interface DiagnosticPath {
  correctDiagnosis: string;
  chosenDiagnosis: string;
  mistake: Mistake;
  /** All diagnoses in the table, the true one included. */
  totalCandidates: number;
  steps: PathStep[];
  /** Diagnoses still possible with the facts the student gathered (true diagnosis included). */
  openAfterInterview: string[];
  /** The fact that rules out the chosen (wrong) answer, if any. */
  chosenRuledOutBy: PathStep | null;
  /** Facts the student had that point towards their wrong answer: why it looked plausible. */
  chosenSupportedBy: { factId: string; factText: string }[];
}

export function analysePath(c: CaseCard, known: KnownFacts, chosen: string): DiagnosticPath {
  const factText = new Map(c.facts.map((f) => [f.id, f.text]));
  const factOrder = new Map(c.facts.map((f, i) => [f.id, i]));
  const correct = c.differentials.find((d) => d.correct)!;
  const remaining = new Set(c.differentials.filter((d) => !d.correct).map((d) => d.diagnosis));
  const ruledOutBy = indexRuleOuts(c.differentials);
  const steps: PathStep[] = [];

  const takeStep = (factId: string, asked: boolean) => {
    const dropped = [...(ruledOutBy.get(factId) ?? [])].filter((d) => remaining.has(d));
    if (dropped.length === 0) return;
    dropped.forEach((d) => remaining.delete(d));
    steps.push({ factId, factText: factText.get(factId) ?? factId, asked, turn: asked ? known.get(factId) ?? null : null, rulesOut: dropped });
  };

  // 1. The student's own path, in the order the facts came up.
  const askedFacts = [...known.keys()]
    .filter((id) => factText.has(id))
    .sort((a, b) => (known.get(a) ?? Infinity) - (known.get(b) ?? Infinity) || factOrder.get(a)! - factOrder.get(b)!);
  for (const id of askedFacts) takeStep(id, true);
  const openAfterInterview = [correct.diagnosis, ...remaining];

  // 2. The questions that were missing: greedily, the one that rules out the most.
  while (remaining.size > 0) {
    let best: string | null = null;
    let bestCount = 0;
    for (const f of c.facts) {
      if (known.has(f.id)) continue;
      const count = [...(ruledOutBy.get(f.id) ?? [])].filter((d) => remaining.has(d)).length;
      if (count > bestCount) {
        best = f.id;
        bestCount = count;
      }
    }
    if (!best) break; // can't happen with a valid table, but never loop forever
    takeStep(best, false);
  }

  const isCorrect = normalise(chosen) === normalise(correct.diagnosis);
  const chosenRuledOutBy = isCorrect ? null : steps.find((s) => s.rulesOut.some((d) => normalise(d) === normalise(chosen))) ?? null;
  const chosenEntry = c.differentials.find((d) => normalise(d.diagnosis) === normalise(chosen));

  let mistake: Mistake;
  if (isCorrect) mistake = openAfterInterview.length === 1 ? "none" : "lucky-guess";
  else mistake = chosenRuledOutBy?.asked ? "overlooked-fact" : "missed-questions";

  return {
    correctDiagnosis: correct.diagnosis,
    chosenDiagnosis: chosen,
    mistake,
    totalCandidates: c.differentials.length,
    steps,
    openAfterInterview,
    chosenRuledOutBy,
    chosenSupportedBy: (chosenEntry && !isCorrect ? chosenEntry.supports : [])
      .filter((id) => known.has(id))
      .map((id) => ({ factId: id, factText: factText.get(id) ?? id })),
  };
}

/** fact id → diagnoses it rules out */
function indexRuleOuts(differentials: Differential[]): Map<string, Set<string>> {
  const index = new Map<string, Set<string>>();
  for (const d of differentials) {
    for (const id of d.rulesOut) {
      if (!index.has(id)) index.set(id, new Set());
      index.get(id)!.add(d.diagnosis);
    }
  }
  return index;
}

const normalise = (s: string) => s.trim().toLowerCase();
