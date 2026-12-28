import { useRef, useEffect } from "react";
import "./resume.css";
import Markdown from "react-markdown";
import { FileText, X } from "lucide-react";

export function Resume({
  data,
  error,
  onClose,
}: {
  data?: { text: string };
  error: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current!;

    el.showModal();

    return () => el.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Resume"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="resume-sheet">
        <div className="resume-title">
          <FileText size={19} />
          Resume
          <button onClick={onClose} aria-label="Close resume">
            <X size={19} />
          </button>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <article className="prose">
            <Markdown skipHtml disallowedElements={["img"]}>
              {data?.text ?? "Loading resume…"}
            </Markdown>
          </article>
        )}
      </div>
    </dialog>
  );
}
