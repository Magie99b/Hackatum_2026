"use client";

import Link from "next/link";
import Image from "next/image";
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
  // Notes state persisted per case in localStorage
  const notesKey = `interview-notes-${patientCase.id}`;
  const [notes, setNotes] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem(notesKey) ?? "";
    }
    return "";
  });

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setNotes(value);
    if (typeof window !== "undefined") {
      localStorage.setItem(notesKey, value);
    }
  };

  const [diagnosisOpen, setDiagnosisOpen] = useState(false);
  const [finished, setFinished] = useState(false);

  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { caseId: patientCase.id },
    }),
  });

  const isReplying = status === "submitted" || status === "streaming";

  async function handleSend(text: string) {
    if (isReplying) await stop();
    sendMessage({ text });
  }

  return (
    <div className="flex h-screen bg-white">
      {/* Left panel: patient image and notes */}
      <div className="w-1/2 flex flex-col p-4 border-r border-gray-200 overflow-auto">
        <Image
          src={`/images/${patientCase.id}.jpg`}
          alt={`Patient ${patientCase.patient.name}`}
          width={400}
          height={400}
          className="mb-4 rounded-md object-cover"
        />
        <textarea
          value={notes}
          onChange={handleNotesChange}
          placeholder="Your notes..."
          className="flex-grow p-2 border rounded-md bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#002466]"
        />
      </div>

      {/* Right panel: chat and diagnosis */}
      <div className="w-1/2 flex flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-[#002466]/50 pb-3 px-4">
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

        <div className="flex-1 overflow-y-auto px-4 py-2">
          <ChatMessages messages={messages} patientName={patientCase.patient.name} isWaiting={status === "submitted"} />
          {error && <p className="mb-2 text-sm text-red-600">{t.interview.error}</p>}
        </div>

        <div className="px-4 pb-4">
          {diagnosisOpen || finished ? (
            <DiagnosisPanel
              caseId={patientCase.id}
              options={diagnosisOptions}
              messages={messages}
              onFinished={() => {
                if (isReplying) stop();
                setFinished(true);
              }}
            />
          ) : (
            <ChatInput onSend={handleSend} onStop={stop} isReplying={isReplying} />
          )}
        </div>
      </div>
    </div>
  );
}
