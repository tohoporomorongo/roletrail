import { useEffect, useState } from "react";
import { read, compare, type Card, type Analysis } from "./api";

function Comparison({ result }: { result: Analysis }) {
  const { skills, match } = result;
  return (
    <div className="comparison">
      <strong>{match.score}/100 resume match</strong>
      {skills.length > 0 && <p>Required skills: {skills.join(", ")}</p>}
      {(
        [
          ["Strengths", match.strengths],
          ["Gaps", match.gaps],
        ] as const
      ).map(
        ([label, items]) =>
          items.length > 0 && (
            <section key={label}>
              <b>{label}</b>
              <ul>
                {items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}

type Discuss = (text: string) => void;
function Job({ job, discuss }: { job: Card; discuss: Discuss }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Analysis>();
  const [pending, setPending] = useState<"compare" | "discuss">();
  const [error, setError] = useState("");
  async function run(action: "compare" | "discuss") {
    setPending(action);
    setError("");
    try {
      const { text } = await read<{ text: string }>("/vacancies/" + job.id);
      if (action === "compare") setResult(await compare(text));
      else discuss(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open this job.");
    } finally {
      setPending(undefined);
    }
  }
  return (
    <li className="job">
      <button
        type="button"
        className="job-toggle"
        aria-controls={"actions-" + job.id}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="company">
          {job.company}
          <small>#{job.id}</small>
        </span>
        <strong>{job.title}</strong>
        <span className="meta">
          {job.city} · {job.format}
        </span>
        <span className="pay">{job.salary}</span>
      </button>
      <div id={"actions-" + job.id} hidden={!open}>
        <div className="actions">
          <button disabled={!!pending} onClick={() => run("compare")}>
            {pending === "compare" ? "Comparing…" : "Compare with resume"}
          </button>
          <button disabled={!!pending} onClick={() => run("discuss")}>
            Discuss in chat
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {result && <Comparison result={result} />}
      </div>
    </li>
  );
}

function useResource<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    read<T>(path, controller.signal)
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path]);
  return { data, error };
}

export function Jobs({ discuss }: { discuss: Discuss }) {
  const [jobsTab, setJobsTab] = useState(true);
  const [query, setQuery] = useState("");
  const jobs = useResource<Card[]>("/vacancies");
  const resume = useResource<{ text: string }>("/resume");
  const term = query.trim().toLowerCase();
  const visible = jobs.data?.filter((job) =>
    [job.company, job.title, job.city, job.format].some((v) =>
      v.toLowerCase().includes(term),
    ),
  );
  return (
    <aside>
      <nav aria-label="Career resources">
        <button aria-pressed={jobsTab} onClick={() => setJobsTab(true)}>
          Jobs {jobs.data && <small>{jobs.data.length}</small>}
        </button>
        <button aria-pressed={!jobsTab} onClick={() => setJobsTab(false)}>
          Resume
        </button>
      </nav>
      <section className="tab" hidden={!jobsTab}>
        <input
          type="search"
          aria-label="Search jobs"
          placeholder="Search roles, companies or cities"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {jobs.error ? (
          <p role="alert">{jobs.error}</p>
        ) : !visible ? (
          <p>Loading jobs…</p>
        ) : !visible.length ? (
          <p>No matching jobs.</p>
        ) : (
          <ul className="list">
            {visible.map((job) => (
              <Job key={job.id} job={job} discuss={discuss} />
            ))}
          </ul>
        )}
      </section>
      <section className="tab" hidden={jobsTab}>
        {resume.error ? (
          <p role="alert">{resume.error}</p>
        ) : (
          <pre>{resume.data?.text ?? "Loading resume…"}</pre>
        )}
      </section>
    </aside>
  );
}
