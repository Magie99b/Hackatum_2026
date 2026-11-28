"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { submitDiagnosis } from "@/app/interview/actions";
import type { DiagnosisResult } from "@/lib/scoring";
import { t } from "@/lib/i18n";

interface Props {
  caseId: string;
  options: string[];
  onCancel: () => void;
  onFinished: () => void;
}

export function DiagnosisPanel({ caseId, options, onCancel, onFinished }: Props) {
  const [choice, setChoice] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosisResult | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit() {
    if (!choice) return;
    startTransition(async () => {
      setResult(await submitDiagnosis(caseId, choice));
      onFinished();
    });
  }

  if (result) {
    return (
      <section className={`rounded-lg border p-4 ${result.correct ? "border-emerald-300 bg-emerald-50" : "border-red-300 bg-red-50"}`}>
        <p className="text-lg font-semibold">{result.correct ? t.diagnosis.correct : t.diagnosis.wrong}</p>
        <p className="mt-1">
          {t.diagnosis.answerWas} <strong>{result.correctDiagnosis}</strong>
        </p>
        {/* A full page load (not <Link>) is intentional: it resets the chat state. */}
        <a href={`/interview?case=${caseId}`} className="mt-3 inline-block text-sm underline">
          {t.diagnosis.restart}
        </a>
        {" · "}
        <Link href="/" className="text-sm underline">
          {t.interview.back}
        </Link>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-4">
      <h2 className="font-medium">{t.diagnosis.title}</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option}
            className={`cursor-pointer rounded-md border px-3 py-2 text-sm ${
              choice === option ? "border-zinc-900 bg-zinc-100" : "border-zinc-200 hover:bg-zinc-50"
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
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {t.diagnosis.submit}
        </button>
        <button onClick={onCancel} className="rounded-md border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-100">
          {t.diagnosis.cancel}
        </button>
      </div>
    </section>
  );
}
