import { useState } from "react";
import {
  Bookmark,
  BriefcaseBusiness,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useResource } from "../../shared/useResource";
import type { Card } from "./api";
import { JobCard } from "./JobCard";
import "./jobs.css";

const storageKey = "career.saved-jobs";

function loadSaved(): number[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");

    return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

export function Jobs({ discuss }: { discuss: (text: string) => void }) {
  const jobs = useResource<Card[]>("/vacancies");
  const [saved, setSaved] = useState(loadSaved);
  const [onlySaved, setOnlySaved] = useState(false);
  const [filters, setFilters] = useState(false);
  const [format, setFormat] = useState("");
  const [query, setQuery] = useState("");

  function toggle(id: number) {
    const next = saved.includes(id)
      ? saved.filter((item) => item !== id)
      : [...saved, id];

    setSaved(next);

    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Storage may be disabled in private browsing. */
    }
  }

  const term = query.trim().toLowerCase();
  const bookmarked = jobs.data?.filter((job) => saved.includes(job.id));
  const visible = (onlySaved ? bookmarked : jobs.data)?.filter(
    (job) =>
      (!format || job.format === format) &&
      [job.title, job.company, job.city, job.format].some((v) =>
        v.toLowerCase().includes(term),
      ),
  );

  return (
    <aside aria-label="Job board">
      <nav className="job-tabs" aria-label="Job lists">
        <button aria-pressed={!onlySaved} onClick={() => setOnlySaved(false)}>
          <BriefcaseBusiness size={17} />
          All jobs <small>{jobs.data?.length}</small>
        </button>
        <button aria-pressed={onlySaved} onClick={() => setOnlySaved(true)}>
          <Bookmark size={16} />
          Saved {!!bookmarked?.length && <small>{bookmarked.length}</small>}
        </button>
      </nav>
      <div className="search">
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label="Search jobs"
            placeholder="Search jobs, companies..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button
          aria-label="Filter by work format"
          aria-expanded={filters}
          className={format ? "active" : ""}
          onClick={() => setFilters(!filters)}
        >
          <SlidersHorizontal size={17} />
        </button>
      </div>
      {(filters || format) && (
        <div className="formats">
          {["", "remote", "hybrid", "on-site"].map((f) => (
            <button
              key={f}
              aria-pressed={format === f}
              onClick={() => {
                setFormat(f);
                setFilters(false);
              }}
            >
              {f || "All"}
            </button>
          ))}
        </div>
      )}
      {jobs.error ? (
        <p role="alert">{jobs.error}</p>
      ) : !visible ? (
        <p>Loading jobs…</p>
      ) : !visible.length ? (
        <p>
          {onlySaved && !bookmarked?.length
            ? "Bookmark a job to save it here."
            : "No matching jobs."}
        </p>
      ) : (
        <ul className="list">
          {visible.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              discuss={discuss}
              saved={saved.includes(job.id)}
              toggle={() => toggle(job.id)}
            />
          ))}
        </ul>
      )}
    </aside>
  );
}
