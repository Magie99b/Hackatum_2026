/** The browser reports a finished Talk session, so its length (= cost) shows up in the server log. */
export async function POST(req: Request) {
  const { caseId, model, seconds, reason } = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof seconds === "number" && Number.isFinite(seconds)) {
    console.info(
      `[voice] case ${String(caseId).slice(0, 8)}: session on ${String(model).slice(0, 40)} ended ` +
        `(${String(reason).slice(0, 20)}) after ${Math.round(seconds)} s`,
    );
  }
  return new Response(null, { status: 204 });
}
