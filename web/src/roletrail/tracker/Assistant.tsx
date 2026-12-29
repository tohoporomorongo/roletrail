import { billingQuery, useReadOnly } from "./billing";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  IconButton,
  TextareaAutosize,
  Tooltip,
  Chip,
} from "@mui/material";
import {
  ArrowUp,
  ArrowUpRight,
  Mic,
  Sparkles,
  Square,
  X,
  FileText,
} from "lucide-react";
import { send } from "../../shared/http";
import { useDictation } from "../useDictation";
import {
  applicationQuery,
  changeApplication,
  connectionQuery,
  messagesQuery,
  refreshApplications,
  undoEvent,
  type Choice,
  type Exchange,
  type Reply,
} from "./api";
import { AttachPdf, type Attached } from "./Upload";
import { ApplicationForm } from "./ApplicationForm";
import { Company } from "./ApplicationTable";

type Outgoing = {
  requestId: string;
  text: string;
  selectedId: string | null;
  resumeVersionId: string | null;
};

// Buttons for one reply. The result replaces them, so nothing runs twice.
function Actions({
  exchange,
  timeZone,
  latest,
}: {
  exchange: Exchange;
  timeZone: string;
  latest: boolean;
}) {
  const readOnly = useReadOnly();
  const [editing, setEditing] = useState(false);
  const { reply } = exchange;
  const client = useQueryClient();
  const act = useMutation({
    mutationFn: (run: () => Promise<{ application: Choice }>) => run(),
    onSettled: () => refreshApplications(client),
  });

  if (readOnly) return null;

  if (act.data) {
    const { company, role, stage } = act.data.application;

    return (
      <p className="receipt" role="status">
        Saved · {company} · {role} · {stage}
      </p>
    );
  }

  const { application, eventId, choices, change } = reply;

  return (
    <div className="reply-actions">
      {latest && reply.draft && (
        <Button onClick={() => setEditing(true)}>Complete application</Button>
      )}
      {editing && reply.draft && (
        <ApplicationForm
          timeZone={timeZone}
          draft={reply.draft}
          close={() => setEditing(false)}
          saved={(id) => {
            setEditing(false);
            location.hash = "applications/" + id;
          }}
        />
      )}
      {act.error && <p role="alert">{act.error.message}</p>}
      {latest &&
        change &&
        choices?.map((c) => (
          <Button
            key={c.id}
            disabled={act.isPending}
            onClick={() =>
              act.mutate(() =>
                changeApplication(c.id, {
                  version: c.version,
                  commandId: exchange.requestId,
                  ...change,
                }),
              )
            }
          >
            {c.company} · {c.role} · {c.stage}
            {c.appliedDay && " · " + c.appliedDay}
            {c.resumeName && " · " + c.resumeName}
          </Button>
        ))}
      {latest && reply.kind === "changed" && application && eventId && (
        <Button
          disabled={act.isPending}
          onClick={() =>
            act.mutate(() =>
              undoEvent(application.id, eventId, application.version),
            )
          }
        >
          Undo
        </Button>
      )}
      {application && (
        <Button href={"#applications/" + application.id}>Open</Button>
      )}
    </div>
  );
}

export function Assistant({
  timeZone,
  selectedId,
  visible = true,
  close,
}: {
  selectedId?: string;
  timeZone: string;
  visible?: boolean;
  close?: () => void;
}) {
  const client = useQueryClient();
  const billing = useQuery({ ...billingQuery, enabled: false }).data;
  const blocked =
    billing?.mode === "sandbox" &&
    (!billing.subscription?.writable || billing.used >= billing.limit);
  const saved = useQuery(connectionQuery).data?.connection;
  const connection = saved?.unavailable ? null : saved;
  const messages = useQuery(messagesQuery);
  const selected = useQuery({
    ...applicationQuery(selectedId ?? ""),
    enabled: !!selectedId,
  }).data;
  const [draft, setDraft] = useState("");
  const [attached, setAttached] = useState<Attached>();
  const thread = useRef<HTMLDivElement>(null);
  const voice = useDictation(
    (text) => setDraft((d) => [d.trimEnd(), text].filter(Boolean).join(" ")),
    visible && !blocked && !!connection,
  );
  const ask = useMutation({
    mutationFn: (message: Outgoing) =>
      send<Reply>("/assistant/messages", message),
    onSuccess: async (reply, { requestId, text }) => {
      if (billing?.mode === "sandbox")
        void client.invalidateQueries(billingQuery);

      client.setQueryData(messagesQuery.queryKey, (old = []) => [
        ...old.filter((m) => m.requestId !== requestId),
        { requestId, content: text, reply },
      ]);

      if (reply.kind !== "message" && reply.kind !== "choose")
        await refreshApplications(client);
    },
  });
  const action = voice.active ? "Stop dictation" : "Start dictation";
  const count = messages.data?.length;

  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [count, ask.status]);

  function submit() {
    if (
      blocked ||
      voice.active ||
      ask.isPending ||
      !connection ||
      !draft.trim()
    )
      return;

    ask.mutate({
      requestId: crypto.randomUUID(),
      text: draft.trim(),
      selectedId: selectedId ?? null,
      resumeVersionId: attached?.versionId ?? null,
    });
    setDraft("");
    setAttached(undefined);
  }

  return (
    <aside>
      <div className="row">
        <Sparkles size={20} className="mint" />
        <h2>Assistant</h2>
        {close && (
          <IconButton
            className="reset"
            onClick={close}
            aria-label="Close assistant"
          >
            <X size={18} />
          </IconButton>
        )}
      </div>
      <Button
        className="model"
        href="#settings"
        endIcon={<ArrowUpRight size={14} />}
      >
        {connection
          ? connection.provider + " · " + connection.model
          : "Connect AI"}
      </Button>
      {selected && selectedId && (
        <div className="context">
          <small>Selected application</small>
          <span className="company">
            <Company item={selected} />
          </span>
        </div>
      )}
      <div className="thread" ref={thread} role="log">
        {!count && !ask.isPending && (
          <p className="hint">
            {connection
              ? "Tell me what happened. For example: “Applied to Kite Labs as Backend Engineer yesterday” or “Failed the technical interview”."
              : "Connect a model to update applications in your own words. Everything also works manually."}
          </p>
        )}
        {messages.data?.map((m, i) => (
          <div key={m.requestId}>
            <div className="message user">
              <span>{m.content}</span>
            </div>
            <div className="message">
              <Sparkles className="mint" size={15} />
              <div>
                <span>{m.reply.text}</span>
                <Actions
                  timeZone={timeZone}
                  exchange={m}
                  latest={i === count! - 1}
                />
              </div>
            </div>
          </div>
        ))}
        {ask.variables && (ask.isPending || ask.error) && (
          <>
            <div className="message user">
              <span>{ask.variables.text}</span>
            </div>
            <div className="message" role={ask.error ? "alert" : "status"}>
              <Sparkles className="mint" size={15} />
              <div>
                <span>{ask.error ? ask.error.message : "Working…"}</span>
                {ask.error && !blocked && (
                  <div className="reply-actions">
                    <Button onClick={() => ask.mutate(ask.variables!)}>
                      Try again
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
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
      {attached && (
        <Chip
          className="attached"
          icon={<FileText size={14} />}
          label={attached.name}
          onDelete={() => setAttached(undefined)}
        />
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TextareaAutosize
          maxRows={5}
          maxLength={4000}
          readOnly={voice.active}
          disabled={blocked || !connection}
          aria-label="Message"
          placeholder={
            blocked
              ? "Check usage in Settings"
              : connection
                ? "What happened?"
                : "Connect AI to chat"
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <AttachPdf
          disabled={blocked || !connection || ask.isPending}
          onAttached={setAttached}
        />
        <Tooltip title={action}>
          <span>
            <IconButton
              type="button"
              aria-label={action}
              className="microphone"
              aria-pressed={voice.active}
              disabled={blocked || !connection}
              onClick={voice.toggle}
            >
              {voice.active ? (
                <Square size={15} fill="currentColor" />
              ) : (
                <Mic size={18} />
              )}
            </IconButton>
          </span>
        </Tooltip>
        <IconButton
          type="submit"
          aria-label="Send"
          disabled={
            blocked ||
            !connection ||
            voice.active ||
            ask.isPending ||
            !draft.trim()
          }
        >
          <ArrowUp size={18} />
        </IconButton>
      </form>
      {connection && voice.supported && (
        <small className="foot">
          <button
            className="language"
            type="button"
            disabled={voice.active}
            aria-label="Switch dictation language"
            onClick={() =>
              voice.setLanguage(voice.language === "ru-RU" ? "en-US" : "ru-RU")
            }
          >
            {voice.language === "ru-RU" ? "RU" : "EN"} ⇄
          </button>{" "}
          Browser dictation may process audio online.
        </small>
      )}
    </aside>
  );
}
