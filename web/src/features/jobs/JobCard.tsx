import { useState } from "react";
import { Bookmark, MapPin, MessageSquare, ScanText } from "lucide-react";
import { compare, type Card, type Analysis } from "./api";
import { read } from "../../shared/http";
import { Comparison } from "./Comparison";
import { CompanyIcon } from "./CompanyIcon";

type Props = {
  job: Card;
  discuss: (text: string) => void;
  saved: boolean;
  toggle: () => void;
};

export function JobCard({ job, discuss, saved, toggle }: Props) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Analysis>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [description, setDescription] = useState("");

  async function expand() {
    setOpen(!open);

    if (open || pending || description) return;

    setPending(true);
    setError("");

    try {
      const { text } = await read<{ text: string }>("/vacancies/" + job.id);

      setDescription(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open this job.");
    } finally {
      setPending(false);
    }
  }

  async function analyze() {
    setPending(true);
    setError("");

    try {
      setResult(await compare(description));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not compare this role.");
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="job">
      <button
        className="job-toggle"
        aria-expanded={open}
        aria-controls={"details-" + job.id}
        onClick={expand}
      >
        <CompanyIcon id={job.id} />
        <span className="job-title">
          <strong>{job.title}</strong>
          <span>{job.company}</span>
        </span>
        <span className="job-meta">
          <MapPin size={14} />
          {job.city}
          {!(job.city.startsWith("Remote") && job.format === "remote") && (
            <>
              <i /> <span>{job.format}</span>
            </>
          )}
        </span>
        <span className="salary">{job.salary}</span>
      </button>
      <button
        className="bookmark"
        aria-label={"Save " + job.title}
        aria-pressed={saved}
        onClick={toggle}
      >
        <Bookmark size={17} fill={saved ? "currentColor" : "none"} />
      </button>
      <div className="details" id={"details-" + job.id} hidden={!open}>
        {description ? (
          <>
            <p>{description}</p>
            <div className="actions">
              <button disabled={pending} onClick={analyze}>
                <ScanText size={15} />
                {pending ? "Comparing…" : "Compare with resume"}
              </button>
              <button onClick={() => discuss(description)}>
                <MessageSquare size={15} />
                Discuss in chat
              </button>
            </div>
          </>
        ) : (
          pending && <p>Loading job…</p>
        )}
        {error && <p role="alert">{error}</p>}
        {result && <Comparison result={result} />}
      </div>
    </li>
  );
}
