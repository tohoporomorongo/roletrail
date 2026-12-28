import { request } from "../../shared/http";

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export async function* streamReply(messages: Message[], signal: AbortSignal) {
  const response = await request("/chat", { messages }, signal);

  if (!response.body) throw new Error("No chat stream returned.");

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) throw new Error("Chat stream interrupted.");

      buffer += value;

      const parts = buffer.split(/\r?\n\r?\n/);

      buffer = parts.pop() ?? "";

      for (const part of parts) {
        if (!part.startsWith("data:")) continue;

        const event = JSON.parse(part.slice(5));

        if (event.type === "done") return;

        if (event.type === "error") throw new Error(event.message);

        if (event.type === "text") yield String(event.text);
      }
    }
  } finally {
    await reader.cancel();
  }
}
