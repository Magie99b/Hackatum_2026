"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UIMessage } from "ai";
import { toTranscript } from "./transcript";

export type VoiceStatus = "idle" | "connecting" | "live" | "error";
export type VoiceError = "mic-denied" | "unavailable" | "failed";
export type VoiceEndReason = "stopped" | "idle" | "max-length" | "hidden" | "closed" | "error";

type SetMessages = (update: (messages: UIMessage[]) => UIMessage[]) => void;
type Api = "live" | "realtime";

/** Talk sessions are billed per minute, so they end after this long or this much silence. */
const VOICE_MAX_MINUTES = 20;
const VOICE_IDLE_SECONDS = 120;
/** Level above which a stream counts as someone speaking (RMS of the samples, 0-1). */
const SPEAKING_LEVEL = 0.02;
/** A connection that isn't up after this long counts as failed (then the fallback model is tried). */
const CONNECT_TIMEOUT_MS = 15_000;

interface Connection {
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  mic: MediaStream;
  audio: HTMLAudioElement;
  ctx: AudioContext;
  api: Api;
  model: string;
  startedAt: number;
  lastActivity: number;
  timers: number[];
}

/**
 * Talk mode: a duplex voice session with the patient over WebRTC. The server creates the
 * session (the API key stays there); this hook sends the mic, plays the patient and writes
 * both sides' words into the same message list as the typed chat, so the usual bubbles,
 * scoring and diagnostic path work unchanged.
 */
export function useVoiceSession(caseId: number, messages: UIMessage[], setMessages: SetMessages) {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [error, setError] = useState<VoiceError | null>(null);
  const [endReason, setEndReason] = useState<VoiceEndReason | null>(null);
  const [studentSpeaking, setStudentSpeaking] = useState(false);
  const [patientSpeaking, setPatientSpeaking] = useState(false);
  const conn = useRef<Connection | null>(null);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /** Adds `delta` to message `id`, creating it at the end of the list the first time. */
  const append = useCallback(
    (id: string, role: "user" | "assistant", delta: string, replace = false) => {
      setMessages((ms) => {
        const i = ms.findIndex((m) => m.id === id);
        if (i < 0) return [...ms, { id, role, parts: [{ type: "text", text: delta }] }];
        const old = ms[i].parts.map((p) => (p.type === "text" ? p.text : "")).join("");
        const next = [...ms];
        next[i] = { ...ms[i], parts: [{ type: "text", text: replace ? delta : old + delta }] };
        return next;
      });
    },
    [setMessages],
  );

  const stop = useCallback(async (reason: VoiceEndReason = "stopped") => {
    const c = conn.current;
    if (!c) return;
    conn.current = null;
    c.timers.forEach((t) => window.clearInterval(t));
    // GPT-Live: ask for a clean close (final usage) and give it a moment before hanging up.
    if (c.api === "live" && c.dc.readyState === "open") {
      c.dc.send(JSON.stringify({ type: "session.close" }));
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    c.dc.close();
    c.pc.close();
    c.mic.getTracks().forEach((t) => t.stop());
    c.audio.srcObject = null;
    c.ctx.close().catch(() => {});
    setStudentSpeaking(false);
    setPatientSpeaking(false);
    setStatus("idle");
    setEndReason(reason);
    navigator.sendBeacon?.(
      "/api/voice/end",
      new Blob([JSON.stringify({ caseId, model: c.model, reason, seconds: (Date.now() - c.startedAt) / 1000 })], {
        type: "application/json",
      }),
    );
  }, [caseId]);

  const start = useCallback(async () => {
    if (conn.current || status === "connecting") return;
    setError(null);
    setEndReason(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      setStatus("error");
      setError("unavailable");
      return;
    }
    setStatus("connecting");

    let mic: MediaStream;
    try {
      // Echo cancellation keeps the patient from hearing (and answering) itself.
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setStatus("error");
      setError("mic-denied");
      return;
    }

    const history = toTranscript(messagesRef.current);
    const first = await connect(caseId, mic, history, false);
    const c = first ?? (await connect(caseId, mic, history, true));
    if (!c) {
      mic.getTracks().forEach((t) => t.stop());
      setStatus("error");
      setError("failed");
      return;
    }
    conn.current = c;
    setStatus("live");

    // Transcript events → bubbles. GPT-Live sends bare deltas without turn IDs, so a new
    // bubble starts whenever the speaker changes. The Realtime API names each item.
    let current: { role: "user" | "assistant"; id: string } | null = null;
    const liveDelta = (role: "user" | "assistant", delta: string) => {
      if (!delta) return;
      if (current?.role !== role) current = { role, id: `voice-${role}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
      append(current.id, role, delta);
    };
    c.dc.addEventListener("message", (e) => {
      let ev: Record<string, unknown>;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      c.lastActivity = Date.now();
      const type = ev.type as string;
      const itemId = typeof ev.item_id === "string" ? `voice-${ev.item_id}` : "";
      switch (type) {
        // GPT-Live
        case "session.input_transcript.delta":
          return liveDelta("user", ev.delta as string);
        case "session.output_transcript.delta":
          return liveDelta("assistant", ev.delta as string);
        case "session.closed":
          if (conn.current === c) void stop("closed");
          return;
        // Realtime: the student's bubble is placed when they start speaking, so it stays
        // above the patient's reply even if the transcription finishes later.
        case "input_audio_buffer.speech_started":
          if (itemId) append(itemId, "user", "");
          return;
        case "conversation.item.input_audio_transcription.delta":
          if (itemId) append(itemId, "user", ev.delta as string);
          return;
        case "conversation.item.input_audio_transcription.completed":
          if (itemId) append(itemId, "user", ((ev.transcript as string) ?? "").trim(), true);
          return;
        case "response.output_audio_transcript.delta":
          if (itemId) append(itemId, "assistant", ev.delta as string);
          return;
        case "response.output_audio_transcript.done":
          if (itemId) append(itemId, "assistant", (ev.transcript as string) ?? "", true);
          return;
        case "error":
          console.error("[voice] error event:", ev.error);
          return;
      }
    });
    c.pc.addEventListener("connectionstatechange", () => {
      if (conn.current === c && c.pc.connectionState === "failed") {
        setError("failed");
        void stop("error");
      }
    });

    // Speaking indicators from the audio itself (works the same for both APIs),
    // plus the cost guards: maximum length and silence.
    const level = (stream: MediaStream) => {
      const analyser = c.ctx.createAnalyser();
      analyser.fftSize = 512;
      c.ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      return () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        return Math.sqrt(sum / buf.length);
      };
    };
    const micLevel = level(mic);
    let patientLevel: (() => number) | null = null;
    c.timers.push(
      window.setInterval(() => {
        const remote = c.audio.srcObject as MediaStream | null;
        if (!patientLevel && remote?.getAudioTracks().length) patientLevel = level(remote);
        const s = micLevel() > SPEAKING_LEVEL;
        const p = (patientLevel?.() ?? 0) > SPEAKING_LEVEL;
        if (s || p) c.lastActivity = Date.now();
        setStudentSpeaking(s);
        setPatientSpeaking(p);
      }, 150),
      window.setInterval(() => {
        if (Date.now() - c.startedAt > VOICE_MAX_MINUTES * 60_000) void stop("max-length");
        else if (Date.now() - c.lastActivity > VOICE_IDLE_SECONDS * 1000) void stop("idle");
      }, 5_000),
    );
  }, [append, caseId, status, stop]);

  // End the session when the tab is hidden or the page is left: it's billed per minute.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void stop("hidden");
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void stop("stopped");
    };
  }, [stop]);

  return { status, error, endReason, studentSpeaking, patientSpeaking, start, stop };
}

/**
 * One connection attempt: offer → our server → OpenAI → answer. Resolves when audio is
 * flowing, or null when it failed (the caller then tries the fallback model).
 */
async function connect(
  caseId: number,
  mic: MediaStream,
  history: ReturnType<typeof toTranscript>,
  fallback: boolean,
): Promise<Connection | null> {
  const pc = new RTCPeerConnection();
  const audio = new Audio();
  audio.autoplay = true;
  pc.ontrack = (e) => (audio.srcObject = e.streams[0]);
  mic.getAudioTracks().forEach((track) => pc.addTrack(track, mic));
  // The event channel must exist before the offer is made.
  const dc = pc.createDataChannel("oai-events");

  try {
    await pc.setLocalDescription(await pc.createOffer());
    const r = await fetch("/api/voice/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, sdp: pc.localDescription?.sdp, fallback, history }),
    });
    if (!r.ok) throw new Error(`session route: HTTP ${r.status} ${await r.text()}`);
    const { api, model, sdp } = (await r.json()) as { api: Api; model: string; sdp: string };
    await pc.setRemoteDescription({ type: "answer", sdp });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("connection timed out")), CONNECT_TIMEOUT_MS);
      const check = () => {
        if (pc.connectionState === "connected") {
          clearTimeout(timer);
          resolve();
        } else if (pc.connectionState === "failed") {
          clearTimeout(timer);
          reject(new Error("connection failed"));
        }
      };
      pc.addEventListener("connectionstatechange", check);
      check();
    });

    console.info(`[voice] connected to ${model} (${api})`);
    const now = Date.now();
    // Created after the user's click, so the browser allows it to play.
    return { pc, dc, mic, audio, ctx: new AudioContext(), api, model, startedAt: now, lastActivity: now, timers: [] };
  } catch (e) {
    console.error(`[voice] ${fallback ? "fallback" : "GPT-Live"} connection failed:`, e);
    dc.close();
    pc.close();
    audio.srcObject = null;
    return null;
  }
}
