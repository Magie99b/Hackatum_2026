import type { DiagnosticPath, PathStep } from "@/lib/automaton";
import { fill, t } from "@/lib/i18n";

/**
 * Draws the diagnostic path as a vertical tree: the trunk is the sequence of
 * questions, each branch the diagnoses that question rules out, and the leaf
 * the one diagnosis left. Solid = the student's own interview, dashed = the
 * questions they didn't ask.
 */
export function DiagnosticPathView({ path }: { path: DiagnosticPath }) {
  const asked = path.steps.filter((s) => s.asked);
  const missing = path.steps.filter((s) => !s.asked);
  const studentReachedLeaf = path.openAfterInterview.length === 1;

  return (
    <div className="rounded-lg border border-[#002466]/50 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-[#002466]">{t.path.title}</h3>
        <div className="flex gap-3 text-xs text-[#002466]/60">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#002466]" /> {t.path.legendAsked}
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-dashed border-[#002466]/50 bg-white" />{" "}
            {t.path.legendMissing}
          </span>
        </div>
      </div>

      <Summary path={path} />

      <div className="mt-4 text-sm">
        <p className="ml-[3px] font-medium text-[#002466]">{fill(t.path.start, { count: path.totalCandidates })}</p>

        {asked.length > 0 && (
          <ol className="ml-2 mt-1 space-y-3 border-l-2 border-[#002466] pb-1 pt-2">
            {asked.map((step) => (
              <Step key={step.factId} step={step} chosen={path.chosenDiagnosis} />
            ))}
          </ol>
        )}

        {!studentReachedLeaf && (
          <p className="ml-2 border-l-2 border-dashed border-[#002466]/40 py-2 pl-4 text-xs text-[#002466]/60">
            {fill(t.path.interviewEnd, { list: path.openAfterInterview.join(", ") })}
          </p>
        )}

        {missing.length > 0 && (
          <ol className="ml-2 space-y-3 border-l-2 border-dashed border-[#002466]/40 pb-1 pt-2">
            {missing.map((step) => (
              <Step key={step.factId} step={step} chosen={path.chosenDiagnosis} />
            ))}
          </ol>
        )}

        <div className="ml-2 border-l-2 border-transparent pt-1">
          <div className="-ml-[9px] flex items-center gap-2">
            <span className="inline-block h-4 w-4 rotate-45 rounded-sm bg-emerald-600" />
            <span className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 font-semibold text-emerald-900">
              {path.correctDiagnosis}
            </span>
            <span className="text-xs text-[#002466]/60">{t.path.leaf}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Summary({ path }: { path: DiagnosticPath }) {
  const fact = path.chosenRuledOutBy?.factText ?? "";
  const text = fill(t.path.summary[path.mistake], {
    chosen: path.chosenDiagnosis,
    fact,
    count: path.openAfterInterview.length - 1,
  });

  return (
    <div className="mt-2 space-y-2 text-sm text-[#002466]/80">
      <p>{text}</p>
      {path.chosenSupportedBy.length > 0 && (
        <div>
          <p className="text-xs font-medium text-[#002466]/60">{fill(t.path.plausibleBecause, { chosen: path.chosenDiagnosis })}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#002466]/70">
            {path.chosenSupportedBy.map((f) => (
              <li key={f.factId}>{f.factText}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Step({ step, chosen }: { step: PathStep; chosen: string }) {
  const label = step.asked
    ? step.turn !== null
      ? fill(t.path.question, { turn: step.turn })
      : t.path.askedNoTurn
    : t.path.notAsked;

  return (
    <li className="relative pl-5">
      <span
        aria-hidden
        className={`absolute -left-[7px] top-1 h-3 w-3 rounded-full ${
          step.asked ? "bg-[#002466]" : "border-2 border-dashed border-[#002466]/50 bg-white"
        }`}
      />
      <p className="text-xs font-medium uppercase tracking-wide text-[#002466]/60">{label}</p>
      <p className={step.asked ? "text-[#002466]" : "text-[#002466]/70"}>{step.factText}</p>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-[#002466]/60">{step.asked ? t.path.rulesOut : t.path.wouldRuleOut}</span>
        {step.rulesOut.map((d) => {
          const isChosen = d.trim().toLowerCase() === chosen.trim().toLowerCase();
          return (
            <span
              key={d}
              className={`rounded-full border px-2 py-0.5 text-xs line-through decoration-1 ${
                isChosen
                  ? "border-red-300 bg-red-50 font-semibold text-red-800"
                  : "border-[#002466]/30 bg-[#002466]/5 text-[#002466]/60"
              }`}
            >
              {d}
              {isChosen && <span className="ml-1 no-underline">({t.path.yourAnswer})</span>}
            </span>
          );
        })}
      </div>
    </li>
  );
}