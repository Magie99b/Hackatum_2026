import { notFound } from "next/navigation";
import { loadCase, parseCaseId, toSummary } from "@/lib/case";
import { diagnosisOptions } from "@/lib/scoring";
import { Interview } from "@/components/Interview";

export default async function InterviewPage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>;
}) {
  const caseId = parseCaseId((await searchParams).case);
  if (caseId === null) notFound();

  const patientCase = await loadCase(caseId).catch(() => notFound());

  return (
    <Interview
      patientCase={toSummary(patientCase)}
      diagnosisOptions={diagnosisOptions(patientCase)}
    />
  );
}
