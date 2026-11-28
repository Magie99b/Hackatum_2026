"use server";

import { isValidId, loadCase } from "@/lib/case";
import { checkDiagnosis, type DiagnosisResult } from "@/lib/scoring";

/** Runs on the server so the true diagnosis never reaches the browser before the guess. */
export async function submitDiagnosis(caseId: string, choice: string): Promise<DiagnosisResult> {
  if (!isValidId(caseId)) throw new Error("Invalid case id");
  return checkDiagnosis(await loadCase(caseId), choice);
}
