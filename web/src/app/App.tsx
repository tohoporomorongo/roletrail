import { useRef, useState } from "react";
import { BriefcaseBusiness, FileText, MessageSquare, Plus } from "lucide-react";
import { Chat } from "../features/chat/Chat";
import { Jobs } from "../features/jobs/Jobs";
import { Resume } from "../features/resume/Resume";
import { useResource } from "../shared/useResource";

export function App() {
  const [draft, setDraft] = useState("");
  const [session, setSession] = useState(0);
  const [showJobs, setShowJobs] = useState(false);
  const [showResume, setShowResume] = useState(false);
  const [hasHistory, setHasHistory] = useState(false);
  const [attached, setAttached] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const resume = useResource<{ text: string }>("/resume");

  function focusChat() {
    setShowJobs(false);
    requestAnimationFrame(() => input.current?.focus());
  }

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
    focusChat();
  }

  function reset() {
    if (
      (hasHistory || draft.trim() || attached) &&
      !window.confirm("Clear this conversation and start a new chat?")
    )
      return;

    setSession((s) => s + 1);
    setHasHistory(false);
    setDraft("");
    setAttached(false);
    focusChat();
  }

  return (
    <>
      <header className="topbar">
        <h1>
          <svg
            width="34"
            height="34"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
          >
            <rect width="36" height="36" rx="11" fill="url(#brand)" />
            <path
              d="M17.5 5C19 14 22 16 31 18C22 19.5 19 22 17.5 31C16 22 13 19.5 5 18C13 16 16 14 17.5 5"
              fill="white"
            />
            <path
              d="M26 5Q26.5 9 30 9.5Q26.5 10 26 14Q25.5 10 22 9.5Q25.5 9 26 5"
              fill="white"
            />
            <defs>
              <linearGradient id="brand" x2=".8" y2="1">
                <stop stopColor="#a478ff" />
                <stop offset="1" stopColor="#5838dd" />
              </linearGradient>
            </defs>
          </svg>
          Career Assistant
        </h1>
        <button
          className="resume-link"
          aria-label="Resume"
          onClick={() => setShowResume(true)}
        >
          <FileText size={17} />
          <span>Resume</span>
        </button>
        <button className="primary" aria-label="New chat" onClick={reset}>
          <Plus size={18} />
          <span>New chat</span>
        </button>
      </header>
      <nav aria-label="Workspace" className="mobile-nav">
        <button aria-pressed={!showJobs} onClick={() => setShowJobs(false)}>
          <MessageSquare size={16} /> Chat
        </button>
        <button aria-pressed={showJobs} onClick={() => setShowJobs(true)}>
          <BriefcaseBusiness size={16} /> Jobs
        </button>
      </nav>
      <main className={showJobs ? "show-jobs" : ""}>
        <Jobs discuss={discuss} />
        <Chat
          key={session}
          draft={draft}
          setDraft={setDraft}
          input={input}
          onHistory={setHasHistory}
          resume={resume.data?.text}
          attached={attached}
          setAttached={setAttached}
        />
      </main>
      {showResume && (
        <Resume {...resume} onClose={() => setShowResume(false)} />
      )}
    </>
  );
}
