"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { CaseSummary } from "@/lib/case";
import { t } from "@/lib/i18n";
import { useSpokenReplies } from "@/lib/useSpokenReplies";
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
  const [speak, setSpeak] = useState(true);
  const [provider, setProvider] = useState<"gemini" | "openai">("gemini");

  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { caseId: patientCase.id },
    }),
  });

  const isReplying = status === "submitted" || status === "streaming";
  const { cancel } = useSpokenReplies(messages, status, speak && !finished, patientCase.id);


  // The student may interrupt: a new message stops the reply and the audio.
    async function handleSend(text: string) {
      cancel();
      if (isReplying) await stop();
      sendMessage({ text }, { body: { provider } });
    }

    return (
    <div className="flex h-screen bg-white">
      {/* Left panel: patient image and notes */}
      <div className="w-1/3 flex flex-col p-4 border-r border-[#002466] overflow-hidden">
        <div className="flex justify-center mb-3">
          <Image
            src={`/images/${patientCase.id}.jpg`}
            alt={`Patient ${patientCase.patient.name}`}
            width={140}
            height={140}
            className="rounded-full object-cover shadow-md"
          />
        </div>
        <textarea
          value={notes}
          onChange={handleNotesChange}
          placeholder="Write down your thoughts…"
          className="flex-grow w-full rounded-md border border-[#002466] bg-white p-3 text-sm leading-relaxed text-gray-800 shadow-inner placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#002466] resize-none"
        />
      </div>

      {/* Right panel: chat and diagnosis */}
      <div className="w-2/3 flex flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-[#002466]/50 pb-3 px-4">
          <div>
            <Link href="/" className="text-sm text-[#002466]/50 hover:underline">
              ← {t.interview.back}
            </Link>
            <h1 className="text-lg font-semibold text-[#002466]">
              {patientCase.patient.name}, {patientCase.patient.age}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setProvider((p) => (p === "gemini" ? "openai" : "gemini"))}
              disabled={isReplying}
              className="text-sm text-[#002466]/70 hover:underline disabled:opacity-50"
            >
              Model: {provider === "gemini" ? "Gemini" : "OpenAI"}
            </button>
            <button
              onClick={() => { if (speak) cancel(); setSpeak((s) => !s); }}
              className="text-sm text-[#002466]/70 hover:underline"
            >
              {speak ? "🔊 Voice on" : "🔇 Voice off"}
            </button>
            <button
              onClick={() => setDiagnosisOpen(true)}
              className="shrink-0 rounded-md bg-[#002466] px-3 py-2 text-sm font-medium text-white hover:bg-[#002466]/85"
            >
              {t.diagnosis.open}
            </button>
          </div>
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
                cancel();
                if (isReplying) stop();
                setFinished(true);
              }}
            />
          ) : (
            <ChatInput
              onSend={handleSend}
              onStop={() => { cancel(); stop(); }}
              isReplying={isReplying}
            />
          )}
        </div>
      </div>
    </div>
  );
}
