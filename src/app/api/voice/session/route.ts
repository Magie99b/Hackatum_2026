import { isValidCaseId, loadCase } from "@/lib/case";
import { buildSystemPrompt } from "@/lib/prompt";
import {
  LIVE_FALLBACK_MODEL_ID,
  LIVE_MODEL_ID,
  PATIENT_MAX_OUTPUT_TOKENS,
  TRANSCRIBE_MODEL_ID,
  hasOpenAIKey,
} from "@/lib/llm";
import type { TranscriptMessage } from "@/lib/scoring";
import { patientVoice, voiceInstructions, type VoiceApi } from "@/lib/voice";

const MAX_SDP_LENGTH = 20_000;
const MAX_HISTORY_CHARS = 20_000;

interface SessionRequest {
  caseId: unknown;
  sdp: unknown;
  /** True when a GPT-Live connection failed in the browser: go straight to the Realtime model. */
  fallback?: unknown;
  history?: unknown;
}

/**
 * Starts a Talk session. The browser sends its WebRTC offer; this route creates the
 * session at OpenAI with the API key (which never leaves the server) and returns the
 * answer. GPT-Live first; if that fails, the Realtime fallback model with the same offer.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as SessionRequest;
  const { caseId, sdp } = body;
  if (!isValidCaseId(caseId) || typeof sdp !== "string" || !sdp.startsWith("v=") || sdp.length > MAX_SDP_LENGTH) {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  if (!hasOpenAIKey()) return Response.json({ error: "OPENAI_API_KEY is not set in .env.local" }, { status: 500 });

  let patientCase;
  try {
    patientCase = await loadCase(caseId);
  } catch {
    return Response.json({ error: "Unknown case" }, { status: 400 });
  }
  const systemPrompt = await buildSystemPrompt(patientCase);
  const history = toHistory(body.history);

  const attempts: VoiceApi[] = body.fallback === true ? ["realtime"] : ["live", "realtime"];
  for (const api of attempts) {
    const model = api === "live" ? LIVE_MODEL_ID : LIVE_FALLBACK_MODEL_ID;
    const { voice, delivery } = await patientVoice(patientCase, api);
    const instructions = await voiceInstructions(systemPrompt, delivery, history);
    try {
      const answer = api === "live" ? await startLive(model, instructions, voice, sdp) : await startRealtime(model, instructions, voice, sdp);
      console.info(`[voice] case ${caseId}: session started on ${model} (${api}), voice ${voice}`);
      return Response.json({ api, model, sdp: answer });
    } catch (error) {
      console.error(`[voice] case ${caseId}: ${model} (${api}) failed:`, error instanceof Error ? error.message : error);
    }
  }
  return Response.json({ error: "No voice model could be reached. See the server terminal." }, { status: 502 });
}

/** GPT-Live: POST /v1/live/sessions with the offer; the answer is in transport.sdp. */
async function startLive(model: string, instructions: string, voice: string, sdp: string): Promise<string> {
  const r = await fetch("https://api.openai.com/v1/live/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // No audio.format: WebRTC negotiates it.
      session: { model, instructions, audio: { output: { voice } } },
      transport: { type: "webrtc", sdp },
    }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  const json = (await r.json()) as { transport?: { sdp?: string } };
  if (!json.transport?.sdp) throw new Error("no SDP answer in the response");
  return json.transport.sdp;
}

/** Realtime: POST /v1/realtime/calls (multipart: sdp + session); the answer is the body. */
async function startRealtime(model: string, instructions: string, voice: string, sdp: string): Promise<string> {
  const session = {
    type: "realtime",
    model,
    instructions,
    max_output_tokens: PATIENT_MAX_OUTPUT_TOKENS,
    audio: {
      input: {
        // GPT-Live transcribes by itself; the Realtime model needs it switched on.
        transcription: { model: TRANSCRIBE_MODEL_ID, language: "en" },
        noise_reduction: { type: "near_field" },
        // The student can cut in: speech interrupts the patient's reply.
        turn_detection: { type: "semantic_vad", create_response: true, interrupt_response: true },
      },
      output: { voice },
    },
  };
  const form = new FormData();
  form.set("sdp", sdp);
  form.set("session", JSON.stringify(session));
  const r = await fetch("https://api.openai.com/v1/realtime/calls", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 500)}`);
  if (!text.startsWith("v=")) throw new Error("no SDP answer in the response");
  return text;
}

/** Keeps only well-formed messages and caps their total size. */
function toHistory(value: unknown): TranscriptMessage[] {
  if (!Array.isArray(value)) return [];
  const out: TranscriptMessage[] = [];
  let chars = 0;
  for (const m of value) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.text !== "string") continue;
    chars += m.text.length;
    if (chars > MAX_HISTORY_CHARS) break;
    out.push({ role: m.role, text: m.text });
  }
  return out;
}
