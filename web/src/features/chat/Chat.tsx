import { useEffect, useRef } from "react";
import { useChat, type ChatProps } from "./useChat";
import { ArrowUp, Paperclip, Square, X, Sparkles } from "lucide-react";
import Markdown from "react-markdown";
import { Welcome } from "./Welcome";
import "./chat.css";

export function Chat(props: ChatProps) {
  const { draft, setDraft, input, resume, attached, setAttached } = props;
  const { messages, busy, error, send, stop } = useChat(props);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  return (
    <section className="chat" aria-label="Chat">
      <div className="messages" ref={log} role="log">
        {!messages.length && (
          <Welcome
            onPick={(text) => {
              if (
                draft.trim() &&
                !window.confirm("Replace your draft with this question?")
              )
                return;

              setDraft(text);
              input.current?.focus();
            }}
          />
        )}
        {messages.map((m, i) => (
          <div className={"msg " + m.role} key={i}>
            {m.role === "assistant" ? (
              <>
                <Sparkles size={20} />
                <div className="prose">
                  <Markdown skipHtml disallowedElements={["img"]}>
                    {m.content}
                  </Markdown>
                </div>
              </>
            ) : (
              <>
                {m.label}
                {m.attached && (
                  <small className="attachment">
                    <Paperclip size={13} />
                    Resume attached
                  </small>
                )}
              </>
            )}
          </div>
        ))}
        {busy && messages.at(-1)?.role === "user" && (
          <span role="status">Thinking…</span>
        )}
      </div>
      <div className="compose">
        {error && <p role="alert">{error}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            ref={input}
            rows={2}
            aria-label="Message"
            placeholder="Ask about jobs, your resume, or interview prep…"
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
          <div className="tools">
            <button
              type="button"
              disabled={!resume || busy}
              aria-pressed={attached}
              onClick={() => setAttached(!attached)}
            >
              <Paperclip size={16} />
              {attached ? "Resume attached" : "Attach resume"}
              {attached && <X size={14} />}
            </button>
            {busy ? (
              <button
                type="button"
                className="send"
                aria-label="Stop"
                onClick={stop}
              >
                <Square size={15} fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                className="send"
                aria-label="Send"
                disabled={!draft.trim()}
              >
                <ArrowUp size={21} strokeWidth={2.3} />
              </button>
            )}
          </div>
        </form>
        <small className="hint">
          Enter to send <span>·</span> Shift + Enter for a new line
        </small>
      </div>
    </section>
  );
}
