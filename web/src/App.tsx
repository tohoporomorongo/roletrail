import { useRef, useState } from "react";
import { Chat } from "./Chat";
import { Jobs } from "./Jobs";

export function App() {
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  function discuss(text: string) {
    if (
      input.current?.value.trim() &&
      !window.confirm("Replace your draft with this job description?")
    )
      return;
    setDraft(
      "Summarize the key requirements and suggest interview questions for this role.\n\n" +
        text,
    );
    input.current?.focus();
  }
  return (
    <>
      <header>
        <span aria-hidden="true">✦</span>
        <h1>Career Assistant</h1>
      </header>
      <main>
        <Jobs discuss={discuss} />
        <Chat draft={draft} setDraft={setDraft} input={input} />
      </main>
    </>
  );
}
