"use client";

import { useCallback, useEffect, useRef } from "react";
import type { UIMessage } from "ai";
import { synthesize } from "./tts-client";

/** Playback speed: 1 = normal, 1.25-1.5 sounds best, above ~1.75 gets warbly. */
const PLAYBACK_RATE = 1.25;

/** Drops *stage directions* and markdown characters so they are not read aloud. */
const clean = (s: string) => s.replace(/\*[^*]*\*/g, "").replace(/[*_#`]/g, "").trim();

function play(url: string, audioRef: { current: HTMLAudioElement | null }) {
  return new Promise<void>((resolve) => {
    const a = new Audio(url);
    a.preservesPitch = true; // time-stretch instead of shifting pitch
    (a as any).webkitPreservesPitch = true; // older Safari
    a.defaultPlaybackRate = PLAYBACK_RATE;
    a.playbackRate = PLAYBACK_RATE;
    a.addEventListener(
      "playing",
      () => {
        a.playbackRate = PLAYBACK_RATE;
        console.info("[tts] audio element: rate", a.playbackRate, "preservesPitch", a.preservesPitch);
      },
      { once: true },
    );
    audioRef.current = a;
    const done = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
    a.onended = a.onpause = a.onerror = done; // pause() on cancel also resolves
    a.play().catch((e) => {
      console.error("[tts] audio.play() blocked or failed:", e);
      done();
    });
  });
}

export function useSpokenReplies(
  messages: UIMessage[],
  status: string,
  enabled: boolean,
  caseId: number,
) {
  const cursor = useRef({ id: "", pos: 0 });
  const epoch = useRef(0);
  const queue = useRef<Promise<string | null>[]>([]);
  const playing = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const cancel = useCallback(() => {
    epoch.current++;
    queue.current = [];
    playing.current = false;
    audioRef.current?.pause();
  }, []);

  const drain = useCallback(async () => {
    if (playing.current) return;
    playing.current = true;
    const mine = epoch.current;
    while (queue.current.length && mine === epoch.current) {
      const url = await queue.current.shift()!;
      if (url && mine === epoch.current) await play(url, audioRef);
    }
    if (mine === epoch.current) playing.current = false;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const last = messages.at(-1);
    if (!last || last.role !== "assistant") return;

    const text = last.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    if (cursor.current.id !== last.id) {
      cursor.current = { id: last.id, pos: 0 };
      console.info("[tts] new reply started streaming in");
    }

    let rest = text.slice(cursor.current.pos);
    let consumed = 0;
    const enqueue = (s: string) => {
      const c = clean(s);
      if (c) {
        console.info("[tts] queued sentence:", c);
        queue.current.push(synthesize(c, caseId)); // starts synthesizing immediately
      }
    };

    let m: RegExpExecArray | null;
    while ((m = /^([\s\S]*?[.!?])\s+/.exec(rest))) {
      enqueue(m[1]);
      consumed += m[0].length;
      rest = rest.slice(m[0].length);
    }
    if (status === "ready" && rest.trim()) {
      // reply finished: speak the tail
      enqueue(rest);
      consumed += rest.length;
    }
    cursor.current.pos += consumed;
    drain();
  }, [messages, status, enabled, caseId, drain]);

  useEffect(() => {
    if (!enabled) cancel();
  }, [enabled, cancel]);

  return { cancel };
}