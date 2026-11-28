"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import type { CaseSummary } from "@/lib/case";
import { t } from "@/lib/i18n";
import { useVoiceSession } from "@/lib/useVoiceSession";
import { ChatMessages } from "./ChatMessages";
import { ChatInput } from "./ChatInput";
import { DiagnosisPanel } from "./DiagnosisPanel";
import { VoiceControls } from "./VoiceControls";

interface Props {
  patientCase: CaseSummary;
  diagnosisOptions: string[];
}

type Mode = "talk" | "type";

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
  const [mode, setMode] = useState<Mode>("talk");

  const { messages, setMessages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { caseId: patientCase.id },
    }),
  });

  const isReplying = status === "submitted" || status === "streaming";
  // Spoken turns go into the same message list as typed ones: same bubbles, same scoring.
  const voice = useVoiceSession(patientCase.id, messages, setMessages);
  useSavedConversation(patientCase.id, messages, setMessages, finished);

  // The student may interrupt: a new message stops the current reply.
  async function handleSend(text: string) {
    if (isReplying) await stop();
    sendMessage({ text });
  }

  function switchMode(next: Mode) {
    if (next === mode) return;
    if (next === "type") void voice.stop();
    if (next === "talk" && isReplying) void stop();
    setMode(next);
  }

  function openDiagnosis() {
    void voice.stop();
    setDiagnosisOpen(true);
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
            className={`rounded-full object-cover shadow-md transition ${
              voice.patientSpeaking ? "ring-4 ring-emerald-400" : ""
            }`}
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
            {!finished && (
              <div role="radiogroup" aria-label={t.voice.modeLabel} className="flex rounded-md border border-[#002466]/50 p-0.5 text-sm">
                {(["talk", "type"] as const).map((m) => (
                  <button
                    key={m}
                    role="radio"
                    aria-checked={mode === m}
                    onClick={() => switchMode(m)}
                    className={`rounded px-3 py-1 ${mode === m ? "bg-[#002466] text-white" : "text-[#002466] hover:bg-[#002466]/10"}`}
                  >
                    {m === "talk" ? t.voice.talk : t.voice.type}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={openDiagnosis}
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
                if (isReplying) stop();
                void voice.stop();
                setFinished(true);
              }}
            />
          ) : mode === "talk" ? (
            <VoiceControls
              patientName={patientCase.patient.name}
              status={voice.status}
              error={voice.error}
              endReason={voice.endReason}
              studentSpeaking={voice.studentSpeaking}
              patientSpeaking={voice.patientSpeaking}
              onStart={() => void voice.start()}
              onStop={() => void voice.stop()}
              onTypeInstead={() => switchMode("type")}
            />
          ) : (
            <ChatInput onSend={handleSend} onStop={() => stop()} isReplying={isReplying} />
          )}
        </div>
      </div>
    </div>
  );
}

/** A pending "delete the saved chat" from leaving the page; cancelled if the page mounts again at once. */
let pendingClear: ReturnType<typeof setTimeout> | undefined;

/**
 * Keeps the conversation (typed and spoken) only while the student is on this page:
 * in sessionStorage, so a reload doesn't lose it, but it is deleted when the student
 * leaves the interview, closes the tab or submits the diagnosis.
 */
function useSavedConversation(
  caseId: number,
  messages: UIMessage[],
  setMessages: (m: UIMessage[]) => void,
  finished: boolean,
) {
  const key = `interview-transcript-${caseId}`;
  const restored = useRef(false);

  useEffect(() => {
    clearTimeout(pendingClear);
    // Chats saved by older versions lived in localStorage and never went away.
    localStorage.removeItem(key);
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (Array.isArray(saved) && saved.length > 0) setMessages(saved as UIMessage[]);
    } catch {
      sessionStorage.removeItem(key);
    }
    restored.current = true;
    // Leaving the page (back to the cases) deletes the chat. Deferred by a tick so that
    // React's development double-mount doesn't delete it while the page stays open.
    return () => {
      pendingClear = setTimeout(() => sessionStorage.removeItem(key), 0);
    };
  }, [key, setMessages]);

  useEffect(() => {
    if (!restored.current) return;
    if (finished) sessionStorage.removeItem(key);
    else if (messages.length > 0) sessionStorage.setItem(key, JSON.stringify(messages));
  }, [key, messages, finished]);
}
