"use client";

import { useEffect, useRef } from "react";
import type { UIMessage } from "ai";
import { t } from "@/lib/i18n";
import { messageText } from "@/lib/transcript";

interface Props {
  messages: UIMessage[];
  patientName: string;
  isWaiting: boolean;
}

export function ChatMessages({ messages, patientName, isWaiting }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  // Keep the newest words in view while the reply streams in.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isWaiting]);

  return (
    <div className="flex-1 space-y-3 overflow-y-auto py-4">
      {messages.length === 0 && (
      <p className="text-center text-sm text-[#002466]/50">{t.interview.emptyHint}</p>
      )}

      {messages
        // Talk mode creates a bubble when someone starts speaking; show it once words arrive.
        .filter((m) => messageText(m).trim())
        .map((m) => (
          <MessageBubble key={m.id} message={m} patientName={patientName} />
        ))}

      {isWaiting && <p className="text-sm text-[#002466]/50">{patientName} …</p>} 
      <div ref={bottomRef} />
    </div>
  );
}

function MessageBubble({ message, patientName }: { message: UIMessage; patientName: string }) {
  const isStudent = message.role === "user";
  const text = messageText(message);

  return (
    <div className={`flex ${isStudent ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-2 ${
          isStudent
            ? "bg-[#002466] text-white"
            : "border border-[#002466]/50 bg-[#002466]/10 text-[#002466]"
        }`}
      >
        <p className="mb-0.5 text-xs opacity-60">{isStudent ? t.interview.you : patientName}</p>
        <p className="whitespace-pre-wrap">{text}</p>
      </div>
    </div>
  );
}