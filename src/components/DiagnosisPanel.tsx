"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { UIMessage } from "ai";
import { submitDiagnosis } from "@/app/interview/actions";
import type { SubmissionResult, TranscriptMessage } from "@/lib/scoring";
import { t } from "@/lib/i18n";
import { DiagnosticPathView } from "./DiagnosticPathView";

interface Props {
  caseId: number;
  options: string[];
  messages: UIMessage[];
  onCancel: () => void;
  onFinished: () => void;
}

function toTranscript(messages: UIMessage[]): TranscriptMessage[] {
  return messages
    .filter((m): m is UIMessage & { role: "user" | "assistant" } => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      role: m.role,
      text: m.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim(),
    }))
    .filter((m) => m.text.length > 0);
}

export function DiagnosisPanel({ caseId, options, messages, onCancel, onFinished }: Props) {
  const [choice, setChoice] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit() {
    if (!choice) return;
    const transcript = toTranscript(messages);
    startTransition(async () => {
      setResult(await submitDiagnosis(caseId, choice, transcript));
      onFinished();
    });
  }

  if (result) {
    const { facts, communication } = result;

    return (
      <section className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
        <div
          className={`rounded-lg border p-4 ${
            result.correct ? "border-emerald-300 bg-emerald-50" : "border-red-300 bg-red-50"
          }`}
        >
          <p className="text-lg font-semibold">{result.correct ? t.diagnosis.correct : t.diagnosis.wrong}</p>
          <p className="mt-1">
            {t.diagnosis.answerWas} <strong>{result.correctDiagnosis}</strong>
          </p>
          {/* A full page load (not <Link>) is intentional: it resets the chat state. */}
          <a href={`/interview?case=${caseId}`} className="mt-3 inline-block text-sm text-[#002466] underline">
            {t.diagnosis.restart}
          </a>
          {" · "}
          <Link href="/" className="text-sm text-[#002466] underline">
            {t.interview.back}
          </Link>
        </div>

        <DiagnosticPathView path={result.path} />

        <div className="rounded-lg border border-[#002466]/50 bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-semibold text-[#002466]">{t.diagnosis.overallScore}</h3>
              <p className="text-xs text-[#002466]/60">{t.diagnosis.overallFormula}</p>
            </div>
            <p className="text-2xl font-bold text-[#002466]">{result.overallPercentage}%</p>
          </div>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-md bg-[#002466]/5 px-3 py-2">
              <span className="text-xs text-[#002466]/60">{t.diagnosis.diagnosisLabel}</span>
              <p className="font-medium text-[#002466]">
                {result.correct ? t.diagnosis.diagnosisCorrectScore : t.diagnosis.diagnosisWrongScore}
              </p>
            </div>
            <div className="rounded-md bg-[#002466]/5 px-3 py-2">
              <span className="text-xs text-[#002466]/60">{t.diagnosis.historyTitle}</span>
              <p className="font-medium text-[#002466]">
                {facts.covered} / {facts.total} ({facts.percentage}%)
              </p>
            </div>
            <div className="rounded-md bg-[#002466]/5 px-3 py-2">
              <span className="text-xs text-[#002466]/60">{t.diagnosis.communicationTitle}</span>
              <p className="font-medium text-[#002466]">
                {communication.score} / {communication.maxScore} ({communication.percentage}%)
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[#002466]/50 bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-medium text-[#002466]">{t.diagnosis.communicationTitle}</h3>
            <span className="text-xs text-[#002466]/60">{t.diagnosis.communicationRubric}</span>
          </div>

          {communication.summary && (
            <p className="mt-2 text-sm text-[#002466]/80">{communication.summary}</p>
          )}

          {(communication.strengths.length > 0 || communication.improvements.length > 0) && (
            <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              {communication.strengths.length > 0 && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
                  <p className="text-xs font-semibold text-emerald-800">{t.diagnosis.strengthsTitle}</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[#002466]/80">
                    {communication.strengths.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {communication.improvements.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50/50 p-3">
                  <p className="text-xs font-semibold text-amber-900">{t.diagnosis.improvementsTitle}</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[#002466]/80">
                    {communication.improvements.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <ul className="mt-3 space-y-2 text-sm">
            {communication.criteria.map((criterion) => (
              <li key={criterion.id} className="rounded-md border border-[#002466]/30 bg-[#002466]/5 px-3 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="block text-xs font-medium text-[#002466]/60">{criterion.framework}</span>
                    <span className="font-medium text-[#002466]">{criterion.name}</span>
                  </div>
                  <span className="shrink-0 font-semibold text-[#002466]">
                    {criterion.score} / {criterion.maxScore}
                  </span>
                </div>
                {criterion.comment && <p className="mt-1 text-xs text-[#002466]/70">{criterion.comment}</p>}
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-[#002466]/50 bg-white p-4">
      <h2 className="font-medium text-[#002466]">{t.diagnosis.title}</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option}
            className={`cursor-pointer rounded-md border px-3 py-2 text-sm text-[#002466] ${
              choice === option
                ? "border-[#002466] bg-[#002466]/20"
                : "border-[#002466]/50 hover:bg-[#002466]/10"
            }`}
          >
            <input
              type="radio"
              name="diagnosis"
              value={option}
              checked={choice === option}
              onChange={() => setChoice(option)}
              className="sr-only"
            />
            {option}
          </label>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <button
          onClick={submit}
          disabled={!choice || isPending}
          className="rounded-md bg-[#002466] px-4 py-2 text-sm font-medium text-white hover:bg-[#002466]/85 disabled:opacity-50"
        >
          {isPending ? t.diagnosis.checking : t.diagnosis.submit}
        </button>
        <button
          onClick={onCancel}
          disabled={isPending}
          className="rounded-md border border-[#002466]/50 px-4 py-2 text-sm text-[#002466] hover:bg-[#002466]/10 disabled:opacity-50"
        >
          {t.diagnosis.cancel}
        </button>
      </div>
    </section>
  );
}