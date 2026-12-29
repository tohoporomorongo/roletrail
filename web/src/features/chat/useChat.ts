import { useEffect, useRef, useState, type RefObject } from "react";
import { streamReply, type Message } from "./api";

type ChatMessage = Message & { label?: string; attached?: boolean };
export type ChatProps = {
  draft: string;
  setDraft: (text: string) => void;
  input: RefObject<HTMLTextAreaElement | null>;
  onHistory: (hasHistory: boolean) => void;
  resume?: string;
  attached: boolean;
  setAttached: (value: boolean) => void;
};

export function useChat({
  draft,
  setDraft,
  input,
  onHistory,
  resume,
  attached,
  setAttached,
}: ChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );

  async function send() {
    if (active.current || !draft.trim()) return;

    const content =
      attached && resume
        ? draft.trim() + "\n\n<resume>\n" + resume + "\n</resume>"
        : draft.trim();

    onHistory(true);

    const controller = new AbortController();

    active.current = controller;
    setDraft("");
    setAttached(false);

    const history: ChatMessage[] = [
      ...messages,
      { role: "user", content, label: draft.trim(), attached },
    ];

    setMessages(history);
    setBusy(true);
    setError("");

    let answer = "";

    try {
      for await (const text of streamReply(
        history.map(({ role, content }) => ({ role, content })),
        controller.signal,
      )) {
        answer += text;
        setMessages([...history, { role: "assistant", content: answer }]);
      }

      if (!answer.trim()) throw new Error("The assistant returned no text.");
    } catch (e) {
      if (active.current !== controller) return;

      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Chat failed.");

      if (!answer.trim()) {
        setMessages(messages);
        onHistory(messages.length > 0);

        if (!input.current?.value) {
          setDraft(draft);
          setAttached(attached);
        }
      }
    } finally {
      active.current = null;
      setBusy(false);
    }
  }

  return { messages, busy, error, send, stop: () => active.current?.abort() };
}
