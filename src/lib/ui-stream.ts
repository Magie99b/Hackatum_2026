import { createUIMessageStream, createUIMessageStreamResponse } from "ai";

/**
 * Turns a stream of text chunks into the AI SDK's UI message stream format,
 * which useChat in the browser understands.
 */
export function textChunksToUIResponse(chunks: AsyncIterable<string>): Response {
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const id = crypto.randomUUID();
      writer.write({ type: "start" });
      writer.write({ type: "text-start", id });
      for await (const delta of chunks) {
        if (delta) writer.write({ type: "text-delta", id, delta });
      }
      writer.write({ type: "text-end", id });
      writer.write({ type: "finish" });
    },
    onError: (error) => {
      console.error("[chat] stream failed:", error);
      return "The patient could not answer. Please try again.";
    },
  });
  return createUIMessageStreamResponse({ stream });
}
