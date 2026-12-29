import { Button, IconButton, Tooltip, TextareaAutosize } from "@mui/material";
import {
  Mic,
  Square,
  ArrowUp,
  ArrowUpRight,
  Sparkles,
  CornerDownRight,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useRef } from "react";
import type { Job } from "./data";
import { useDictation } from "./useDictation";
import { Company } from "./Company";

export type Message = { text: string; user?: boolean };

export function Assistant({
  messages,
  send,
  selected,
  openSettings,
  model,
  reset,
  undo,
  close,
  draft,
  setDraft,
}: {
  messages: Message[];
  send: (s: string) => void;
  selected: Job;
  openSettings: () => void;
  model?: string;
  reset: () => void;
  undo?: () => void;
  close?: () => void;
  draft: string;
  setDraft: (s: string) => void;
}) {
  const voice = useDictation((text) =>
    setDraft([draft.trimEnd(), text].filter(Boolean).join(" ")),
  );
  const action = voice.active ? "Stop dictation" : "Start dictation";
  const thread = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages]);

  return (
    <aside>
      <div className="row">
        <Sparkles size={20} className="mint" />
        <h2>Assistant</h2>
        <Tooltip title="Reset demo">
          <IconButton
            className="reset"
            aria-label="Reset demo"
            onClick={() => {
              voice.cancel();
              reset();
            }}
          >
            <RotateCcw size={16} />
          </IconButton>
        </Tooltip>
        {close && (
          <IconButton onClick={close} aria-label="Close assistant">
            <X size={18} />
          </IconButton>
        )}
      </div>
      <Button
        className="model"
        endIcon={<ArrowUpRight size={14} />}
        onClick={openSettings}
      >
        {model ?? "Connect AI"} · Demo
      </Button>
      <div className="context">
        <small>Selected application</small>
        <Company job={selected} />
      </div>
      <div className="thread" ref={thread} role="log">
        {messages.map((m, index) => (
          <div className={m.user ? "message user" : "message"} key={index}>
            {!m.user && <Sparkles className="mint" size={15} />}
            <span>{m.text}</span>
          </div>
        ))}
        {undo && <Button onClick={undo}>Undo update</Button>}
      </div>
      <div className="suggestions">
        {[
          "I didn’t pass the technical interview.",
          "I’m waiting for the HR interview.",
        ].map((s) => (
          <Button
            key={s}
            disabled={voice.active}
            onClick={() => send(s)}
            startIcon={<CornerDownRight size={15} />}
          >
            {s}
          </Button>
        ))}
      </div>
      {voice.status && (
        <div className="voice-status" role="status">
          {voice.active && <span className="voice-dot" />}
          {voice.status}
          <Button size="small" onClick={voice.cancel}>
            {voice.active ? "Cancel" : "Dismiss"}
          </Button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();

          if (!voice.active && draft.trim()) {
            send(draft.trim());
            setDraft("");
          }
        }}
      >
        <TextareaAutosize
          maxRows={4}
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
          readOnly={voice.active}
          aria-label="Update role"
          placeholder="Update this role…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Tooltip title={action}>
          <IconButton
            type="button"
            aria-label={action}
            className="microphone"
            aria-pressed={voice.active}
            onClick={voice.toggle}
          >
            {voice.active ? (
              <Square size={15} fill="currentColor" />
            ) : (
              <Mic size={18} />
            )}
          </IconButton>
        </Tooltip>
        <IconButton
          type="submit"
          aria-label="Send update"
          disabled={voice.active || !draft.trim()}
        >
          <ArrowUp size={18} />
        </IconButton>
      </form>
      <small className="foot">
        {voice.supported ? (
          <>
            <button
              className="language"
              type="button"
              disabled={voice.active}
              onClick={() =>
                voice.setLanguage(
                  voice.language === "ru-RU" ? "en-US" : "ru-RU",
                )
              }
              aria-label="Switch dictation language"
            >
              {voice.language === "ru-RU" ? "RU" : "EN"} ⇄
            </button>{" "}
            Browser dictation may process audio online.
          </>
        ) : (
          "For voice input, use your keyboard’s microphone."
        )}
      </small>
    </aside>
  );
}
