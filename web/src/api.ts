export interface Card {
  id: number;
  title: string;
  company: string;
  salary: string;
  city: string;
  format: string;
}
export interface Analysis {
  skills: string[];
  match: { score: number; strengths: string[]; gaps: string[] };
}
export interface Message {
  role: "user" | "assistant";
  content: string;
}

async function request(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch("/api" + path, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(
      typeof error?.detail === "string"
        ? error.detail
        : "Could not complete request (" + response.status + ").",
    );
  }
  return response;
}

export async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, undefined, signal)).json();
}

export async function compare(text: string): Promise<Analysis> {
  return (await request("/vacancies/analyze", { text })).json();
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
