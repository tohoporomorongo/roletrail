import { useCallback, useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: SpeechRecognitionResultList }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const fallback = "Use the microphone on your keyboard or type instead.";
const errors: Record<string, string> = {
  "not-allowed": "Microphone access denied. Check site permissions.",
  "service-not-allowed": "Browser dictation is disabled.",
  "audio-capture": "No microphone available.",
  "no-speech": "No speech detected. Try again.",
  network: "Speech recognition is unavailable.",
};

export function useDictation(onText: (text: string) => void, enabled = true) {
  const browser = window as SpeechWindow;
  const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const session = useRef<Recognition | null>(null);
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState("");
  const [language, setLanguage] = useState("ru-RU");

  useEffect(
    () => () => {
      const current = session.current;

      session.current = null;
      current?.abort();
    },
    [],
  );

  const cancel = useCallback(() => {
    const current = session.current;

    session.current = null;
    current?.abort();
    setActive(false);
    setStatus("");
  }, []);

  useEffect(() => {
    if (!enabled && session.current) cancel();
  }, [enabled, cancel]);

  useEffect(() => {
    const hide = () => {
      if (document.hidden && session.current) cancel();
    };

    document.addEventListener("visibilitychange", hide);

    return () => document.removeEventListener("visibilitychange", hide);
  }, [cancel]);

  function toggle() {
    if (!enabled) return;

    if (session.current) {
      try {
        session.current.stop();
      } catch {
        cancel();
        setStatus("Could not finish dictation. " + fallback);
      }

      return;
    }

    if (!Speech) {
      setStatus("Voice input is unavailable in this browser. " + fallback);

      return;
    }

    try {
      const recognition = new Speech();

      session.current = recognition;
      recognition.lang = language;
      recognition.interimResults = true;

      let transcript = "";

      recognition.onresult = ({ results }) => {
        if (session.current !== recognition) return;

        transcript = Array.from(results, (result) =>
          result[0].transcript.trim(),
        )
          .join(" ")
          .trim();
        setStatus(transcript || "Listening…");
      };
      recognition.onerror = ({ error }) => {
        if (session.current !== recognition) return;

        session.current = null;
        setActive(false);
        setStatus((errors[error] ?? "Dictation failed.") + " " + fallback);
      };
      recognition.onend = () => {
        if (session.current !== recognition) return;

        session.current = null;
        setActive(false);
        setStatus(transcript ? "" : "No speech detected. Try again.");

        if (transcript) onText(transcript);
      };
      setStatus("Listening…");
      setActive(true);
      recognition.start();
    } catch {
      cancel();
      setStatus("Could not start dictation. " + fallback);
    }
  }

  return {
    active,
    status,
    language,
    setLanguage,
    toggle,
    cancel,
    supported: !!Speech,
  };
}
