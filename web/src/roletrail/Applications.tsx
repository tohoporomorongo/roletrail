import { lazy, Suspense, useState } from "react";
import { Button, Tooltip } from "@mui/material";
import { ArrowUpRight, FileText } from "lucide-react";
import { months, outcome, type Job } from "./data";

import { Company } from "./Company";

const Preview = lazy(() => import("./Preview"));

export function Applications({
  rows,
  selected,
  select,
  all,
  overview,
}: {
  rows: Job[];
  selected: Job;
  select: (j: Job) => void;
  all: () => void;
  overview: boolean;
}) {
  const [opened, setOpened] = useState(false);
  const [cv, setCv] = useState<Job | null>(null);

  return (
    <article className="panel table">
      <div className="row between">
        <h2>
          {overview
            ? "Recent applications"
            : rows.length + (rows.length === 1 ? " result" : " results")}
        </h2>
        <Button onClick={all} endIcon={<ArrowUpRight size={16} />}>
          {overview ? "View all" : "Clear filters"}
        </Button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Company & role</th>
            <th>Applied</th>
            <th>Resume</th>
            <th>Stage</th>
            <th>Outcome</th>
          </tr>
        </thead>
        <tbody>
          {(overview ? rows.slice(0, 5) : rows).map((j) => (
            <tr key={j.id} className={selected.id === j.id ? "selected" : ""}>
              <td>
                <Tooltip describeChild title="Discuss in assistant">
                  <button className="plain" onClick={() => select(j)}>
                    <Company job={j} />
                  </button>
                </Tooltip>
              </td>
              <td>
                {months[j.month]} {j.day}
              </td>
              <td>
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<FileText size={14} />}
                  onClick={() => {
                    setOpened(true);
                    setCv(j);
                  }}
                >
                  {j.cv}
                </Button>
              </td>
              <td>{j.stage}</td>
              <td>
                <span className={"pill " + outcome(j).split(" ")[0]}>
                  {j.lost
                    ? "Rejected"
                    : j.stage === "Offer"
                      ? "Offer"
                      : "Active"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <p className="empty">No applications match these filters.</p>
      )}
      <Suspense fallback={null}>
        {opened && <Preview cv={cv} onClose={() => setCv(null)} />}
      </Suspense>
    </article>
  );
}
