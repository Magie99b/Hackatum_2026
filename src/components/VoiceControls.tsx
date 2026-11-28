"use client";

import { fill, t } from "@/lib/i18n";
import type { VoiceEndReason, VoiceError, VoiceStatus } from "@/lib/useVoiceSession";

interface Props {
  patientName: string;
  status: VoiceStatus;
  error: VoiceError | null;
  endReason: VoiceEndReason | null;
  studentSpeaking: boolean;
  patientSpeaking: boolean;
  onStart: () => void;
  onStop: () => void;
  onTypeInstead: () => void;
}

/** Talk mode's bottom bar: start/end the conversation and show who is speaking. */
export function VoiceControls(p: Props) {
  const ended = p.endReason && p.endReason in t.voice.ended ? t.voice.ended[p.endReason as keyof typeof t.voice.ended] : null;

  if (p.status === "live") {
    const label = p.patientSpeaking
      ? fill(t.voice.patientSpeaking, { name: p.patientName })
      : p.studentSpeaking
        ? t.voice.youSpeaking
        : t.voice.listening;
    return (
      <div className="flex items-center justify-between gap-3 border-t border-[#002466]/50 pt-3">
        <div className="flex items-center gap-3 text-sm text-[#002466]" aria-live="polite">
          <span
            aria-hidden
            className={`inline-block h-3 w-3 rounded-full transition ${
              p.patientSpeaking || p.studentSpeaking ? "scale-125 bg-emerald-500" : "bg-[#002466]/40"
            } ${p.studentSpeaking ? "animate-pulse" : ""}`}
          />
          {label}
        </div>
        <button
          onClick={p.onStop}
          className="rounded-md border border-[#002466]/50 px-4 py-2 text-sm text-[#002466] hover:bg-[#002466]/10"
        >
          {t.voice.end}
        </button>
      </div>
    );
  }

  const message = p.status === "error" && p.error ? t.voice.errors[p.error] : ended;
  return (
    <div className="space-y-2 border-t border-[#002466]/50 pt-3">
      {message && <p className="text-sm text-red-600">{message}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={p.onStart}
          disabled={p.status === "connecting"}
          className="rounded-md bg-[#002466] px-4 py-2 text-sm font-medium text-white hover:bg-[#002466]/85 disabled:opacity-50"
        >
          🎙 {p.status === "connecting" ? t.voice.connecting : t.voice.start}
        </button>
        {p.status === "error" && (
          <button onClick={p.onTypeInstead} className="text-sm text-[#002466] underline">
            {t.voice.typeInstead}
          </button>
        )}
        <p className="text-xs text-[#002466]/60">{fill(t.voice.startHint, { name: p.patientName })}</p>
      </div>
    </div>
  );
}
