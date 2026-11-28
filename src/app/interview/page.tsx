import { notFound } from "next/navigation";
import { isValidId, loadCase, toSummary } from "@/lib/case";
import { isMockMode } from "@/lib/llm";
import { diagnosisOptions } from "@/lib/scoring";
import { Interview } from "@/components/Interview";

export default async function InterviewPage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>;
}) {
  const { case: caseId } = await searchParams;
  if (!isValidId(caseId)) notFound();

  const patientCase = await loadCase(caseId).catch(() => notFound());

  return (
    <Interview
      patientCase={toSummary(patientCase)}
      diagnosisOptions={diagnosisOptions(patientCase)}
      mockMode={isMockMode()}
    />
  );
}
