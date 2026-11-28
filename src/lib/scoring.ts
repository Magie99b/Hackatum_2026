import type { CaseCard } from "./case";

export interface DiagnosisResult {
  correct: boolean;
  correctDiagnosis: string;
}

/** Sprint 1: exact match against the case card. History checklist comes next. */
export function checkDiagnosis(c: CaseCard, choice: string): DiagnosisResult {
  return {
    correct: normalise(choice) === normalise(c.diagnosis.name),
    correctDiagnosis: c.diagnosis.name,
  };
}

/** The options the student picks from: true diagnosis + differentials, shuffled. */
export function diagnosisOptions(c: CaseCard): string[] {
  const options = [c.diagnosis.name, ...c.differentials];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}

const normalise = (s: string) => s.trim().toLowerCase();
