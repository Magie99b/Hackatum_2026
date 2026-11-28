/**
 * Text-to-speech via our own /api/tts route (which calls OpenAI).
 * The server picks the voice from the case's personality file, so only the case id is sent.
 * Returns an object URL for an MP3 of `text`, or null on failure.
 * Requests may run in parallel; the playback queue in useSpokenReplies keeps the order.
 */
export async function synthesize(text: string, caseId: number): Promise<string | null> {
  const t0 = performance.now();
  try {
    const r = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, caseId }),
    });
    if (!r.ok) {
      console.error("[tts] server error", r.status, await r.text());
      return null;
    }
    const blob = await r.blob();
    console.info(`[tts] audio fetched in ${Math.round(performance.now() - t0)} ms (${Math.round(blob.size / 1024)} KB)`);
    return URL.createObjectURL(blob);
  } catch (e) {
    console.error("[tts] FAILED:", e);
    return null;
  }
}
