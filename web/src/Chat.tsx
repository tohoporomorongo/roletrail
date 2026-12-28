import { useEffect, useRef, useState, type RefObject } from "react";
import { streamReply, type Message } from "./api";

const prompts = [
  [
    "Find jobs",
    "Find remote Node.js roles with a starting salary of at least A$130,000 per year.",
  ],
  [
    "Plan a career move",
    "What should I highlight when moving from backend development into AI engineering?",
  ],
  ["Practice an interview", "Ask me a technical interview question about RAG."],
];

type Props = {
  draft: string;
  setDraft: (text: string) => void;
  input: RefObject<HTMLTextAreaElement | null>;
};

export function Chat({ draft, setDraft, input }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  async function send(content: string, fromDraft = false) {
    if (active.current || !content.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    if (fromDraft) setDraft("");
    const history: Message[] = [...messages, { role: "user", content }];
    setMessages(history);
    setBusy(true);
    setError("");
    let answer = "";
    try {
      for await (const text of streamReply(history, controller.signal)) {
        answer += text;
        setMessages([...history, { role: "assistant", content: answer }]);
      }
      if (!answer.trim()) throw new Error("The assistant returned no text.");
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Chat failed.");
      if (!answer.trim()) {
        setMessages(messages);
        if (fromDraft && !input.current?.value) setDraft(content);
      }
    } finally {
      active.current = null;
      setBusy(false);
    }
  }

  return (
    <section className="chat" aria-label="Chat">
      <div ref={log} className="messages" role="log">
        {!messages.length && (
          <div className="intro">
            <span className="spark" aria-hidden="true">
              ✦
            </span>
            <h2>What’s your next move?</h2>
            <p>
              Pick a role, paste a job description or start with a question.
            </p>
            {prompts.map(([title, text]) => (
              <button className="prompt" key={title} onClick={() => send(text)}>
                <strong>{title}</strong>
                <span>{text}</span>
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={"msg " + m.role}>
            {m.content
              .split(/\*\*(.+?)\*\*/g)
              .map((part, j) =>
                j % 2 ? <strong key={j}>{part}</strong> : part,
              )}
          </div>
        ))}
        {busy && messages.at(-1)?.role === "user" && (
          <span role="status">Thinking…</span>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <form
        id="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft, true);
        }}
      >
        <textarea
          ref={input}
          rows={3}
          aria-label="Message"
          placeholder="Type a message or paste a job description…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div>
          <small>Shift + Enter for a new line</small>
          {busy ? (
            <button type="button" onClick={() => active.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" disabled={!draft.trim()}>
              Send ↑
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
