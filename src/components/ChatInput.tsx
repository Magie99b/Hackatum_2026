"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";

interface Props {
  onSend: (text: string) => void;
  onStop: () => void;
  isReplying: boolean;
}

export function ChatInput({ onSend, onStop, isReplying }: Props) {
  const [input, setInput] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    onSend(text);
    setInput("");
  }

  return (
    // The input stays enabled while the patient replies, so the student can interrupt.
    <form onSubmit={submit} className="flex gap-2 border-t border-[#002466]/50 pt-3">
      <input
        autoFocus
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={t.interview.placeholder}
        className="flex-1 rounded-md border border-[#002466]/50 bg-[#002466]/10 px-3 py-2 text-[#002466] placeholder:text-[#002466]/50 focus:outline-none focus:ring-2 focus:ring-[#002466]/50"
      />
      {isReplying && (
        <button
          type="button"
          onClick={onStop}
          className="rounded-md border border-[#002466]/50 px-3 py-2 text-sm text-[#002466] hover:bg-[#002466]/10"
        >
          {t.interview.stop}
        </button>
      )}
      <button
        type="submit"
        className="rounded-md bg-[#002466] px-4 py-2 text-sm text-white hover:bg-[#002466]/85"
      >
        {t.interview.send}
      </button>
    </form>
  );
}
