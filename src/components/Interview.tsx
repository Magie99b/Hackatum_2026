"use client";

import Link from "next/link";
import { useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { CaseSummary } from "@/lib/case";
import { t } from "@/lib/i18n";
import { ChatMessages } from "./ChatMessages";
import { ChatInput } from "./ChatInput";
import { DiagnosisPanel } from "./DiagnosisPanel";

interface Props {
  patientCase: CaseSummary;
  diagnosisOptions: string[];
}

export function Interview({ patientCase, diagnosisOptions }: Props) {
  const [diagnosisOpen, setDiagnosisOpen] = useState(false);
  const [finished, setFinished] = useState(false);

  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { caseId: patientCase.id },
    }),
  });

  const isReplying = status === "submitted" || status === "streaming";

  // The student may interrupt: a new message stops the reply in progress.
  async function handleSend(text: string) {
    if (isReplying) await stop();
    sendMessage({ text });
  }

  return (
    <main className="mx-auto flex h-screen max-w-3xl flex-col px-4 py-4">
      <header className="flex items-center justify-between gap-4 border-b border-[#002466]/50 pb-3">
        <div>
          <Link href="/" className="text-sm text-[#002466]/50 hover:underline">
            ← {t.interview.back}
          </Link>
          <h1 className="text-lg font-semibold text-[#002466]">
            {patientCase.patient.name}, {patientCase.patient.age}
          </h1>
        </div>
        <button
          onClick={() => setDiagnosisOpen(true)}
          className="shrink-0 rounded-md bg-[#002466] px-3 py-2 text-sm font-medium text-white hover:bg-[#002466]/85"
            >
          {t.diagnosis.open}
        </button>
      </header>

      <ChatMessages messages={messages} patientName={patientCase.patient.name} isWaiting={status === "submitted"} />

      {error && <p className="mb-2 text-sm text-red-600">{t.interview.error}</p>}

      {diagnosisOpen || finished ? (
        <DiagnosisPanel
          caseId={patientCase.id}
          options={diagnosisOptions}
          messages={messages}
          onCancel={() => setDiagnosisOpen(false)}
          onFinished={() => {
            if (isReplying) stop();
            setFinished(true);
          }}
        />
      ) : (
        <ChatInput onSend={handleSend} onStop={stop} isReplying={isReplying} />
      )}
    </main>
  );
}
