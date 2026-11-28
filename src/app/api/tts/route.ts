import { isValidCaseId, loadCase, loadPersonalityProfile } from "@/lib/case";

const MODEL = process.env.OPENAI_TTS_MODEL ?? "gpt-4o-mini-tts";
const DEFAULT_VOICE = process.env.OPENAI_TTS_VOICE ?? "alloy";
const MAX_CHARS = 500; // one spoken sentence is far below this; caps the cost of a single request

/** Voices a personality file may ask for. Anything else falls back to DEFAULT_VOICE. */
const VOICES = new Set([
  "alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse",
]);

// Only the gpt-4o-* speech models accept delivery instructions (tts-1 ignores or rejects them).
const SUPPORTS_INSTRUCTIONS = MODEL.startsWith("gpt-4o");

export async function POST(req: Request) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return new Response("OPENAI_API_KEY is not set in .env.local", { status: 500 });

  const body = await req.json().catch(() => ({}));
  const { text, caseId } = body as { text?: unknown; caseId?: unknown };
  if (typeof text !== "string" || !text.trim() || text.length > MAX_CHARS || !isValidCaseId(caseId)) {
    return new Response("Bad request", { status: 400 });
  }

  // The voice comes from the case file first, then the personality file, then the default.
  // It is never taken from the browser.
  let voice = DEFAULT_VOICE;
  let style: string | undefined;
  try {
    const patientCase = await loadCase(caseId);
    const profile = await loadPersonalityProfile(patientCase.personality);

    const requested = (patientCase.voice ?? profile.voice)?.trim().toLowerCase();
    if (requested && VOICES.has(requested)) {
      voice = requested;
    } else if (requested) {
      console.warn(`[tts] unknown voice "${requested}" for case ${caseId}, using ${DEFAULT_VOICE}`);
    }
    style = patientCase.voiceStyle ?? profile.voiceStyle;
  } catch (e) {
    console.error("[tts] could not load case or personality:", e);
    return new Response("Unknown case", { status: 400 });
  }

  const payload: Record<string, unknown> = { model: MODEL, voice, input: text, response_format: "mp3" };
  if (SUPPORTS_INSTRUCTIONS && style) payload.instructions = style;

  const t0 = Date.now();
  const upstream = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: req.signal,
  });

  if (!upstream.ok) {
    console.error("[tts] OpenAI error", upstream.status, await upstream.text());
    return new Response("TTS request failed", { status: 502 });
  }
  const audio = await upstream.arrayBuffer();

  // The speech endpoint does not report token usage, so log what the request consisted of.
  const inputChars = text.length + (payload.instructions ? String(payload.instructions).length : 0);
  console.info(
    `[tokens] tts case ${caseId} (${MODEL}, voice ${voice}): input ${inputChars} chars ` +
      `(~${Math.ceil(inputChars / 4)} tokens), audio ${Math.round(audio.byteLength / 1024)} KB, ${Date.now() - t0} ms`,
  );

  return new Response(audio, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
  });
}
