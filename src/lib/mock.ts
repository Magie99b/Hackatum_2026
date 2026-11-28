import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import mockReplies from "../../data/mock/replies.json";

const WORD_DELAY_MS = 60;

/**
 * Streams a canned reply word by word in the same UI message stream format as
 * the real route, so streaming and the stop button can be tested for free.
 */
export function mockPatientResponse(turn: number, signal: AbortSignal): Response {
  const text =
    turn === 0
      ? mockReplies.opening
      : mockReplies.replies[(turn - 1) % mockReplies.replies.length];

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const id = `mock-${Date.now()}`;
      writer.write({ type: "start" });
      writer.write({ type: "text-start", id });
      for (const word of text.split(" ")) {
        if (signal.aborted) break;
        writer.write({ type: "text-delta", id, delta: `${word} ` });
        await sleep(WORD_DELAY_MS);
      }
      writer.write({ type: "text-end", id });
      writer.write({ type: "finish" });
    },
  });

  return createUIMessageStreamResponse({ stream });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
