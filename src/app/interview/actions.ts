"use server";

import { isValidId, loadCase } from "@/lib/case";
import {
  scoreInterview,
  type SubmissionResult,
  type TranscriptMessage,
} from "@/lib/scoring";

/** Runs on the server so the true diagnosis and case facts never leak before submission. */
export async function submitDiagnosis(
  caseId: string,
  choice: string,
  transcript: TranscriptMessage[],
): Promise<SubmissionResult> {
  if (!isValidId(caseId)) throw new Error("Invalid case id");
  if (!Array.isArray(transcript)) throw new Error("Invalid transcript");

  const patientCase = await loadCase(caseId);
  return scoreInterview(patientCase, choice, transcript);
}
