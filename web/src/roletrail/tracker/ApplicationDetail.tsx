import { useReadOnly } from "./billing";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@mui/material";
import { ArrowLeft, ExternalLink, FileText, Pencil } from "lucide-react";
import { applicationQuery, previewUrl } from "./api";
import { ApplicationForm } from "./ApplicationForm";
import { formatDate } from "./dates";
import { Interviews } from "./Interviews";
import { Outcome } from "./Outcome";
import { Progress } from "./Progress";
import { Timeline } from "./Timeline";
import { Failure, Loading } from "./State";

export function ApplicationDetail({
  id,
  timeZone,
}: {
  id: string;
  timeZone: string;
}) {
  const { data, error, refetch } = useQuery(applicationQuery(id));
  const readOnly = useReadOnly();
  const [editing, setEditing] = useState(false);

  return (
    <>
      <Button href="#applications" startIcon={<ArrowLeft size={16} />}>
        Applications
      </Button>
      {error ? (
        <Failure error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <div className="row between heading detail-heading">
            <div>
              <h1>{data.company}</h1>
              <p>{data.role}</p>
            </div>
            <span className="row">
              <Outcome value={data.outcome} />
              <Button
                startIcon={<Pencil size={14} />}
                disabled={readOnly}
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
            </span>
          </div>
          {readOnly ? (
            <p>Stage · {data.stage}</p>
          ) : (
            <Progress
              key={data.version}
              application={data}
              timeZone={timeZone}
            />
          )}
          <article className="panel">
            <dl>
              <dt>Applied</dt>
              <dd>{formatDate(data.appliedAt, timeZone)}</dd>
              <dt>Resume</dt>
              <dd>
                {data.resume ? (
                  <a
                    href={previewUrl(data.resume)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <FileText size={14} /> {data.resume.label} v
                    {data.resume.version}
                  </a>
                ) : (
                  "Not attached"
                )}
              </dd>
              {data.url && (
                <>
                  <dt>Posting</dt>
                  <dd>
                    <a href={data.url} target="_blank" rel="noreferrer">
                      <ExternalLink size={14} /> {new URL(data.url).hostname}
                    </a>
                  </dd>
                </>
              )}
              {data.nextAction && (
                <>
                  <dt>Next step</dt>
                  <dd>{data.nextAction}</dd>
                </>
              )}
            </dl>
          </article>
          <Interviews id={data.id} timeZone={timeZone} />
          <Timeline application={data} timeZone={timeZone} />
          {data.description && (
            <article className="panel">
              <h2>Job description</h2>
              <p className="description">{data.description}</p>
            </article>
          )}
          {editing && (
            <ApplicationForm
              current={data}
              timeZone={timeZone}
              close={() => setEditing(false)}
              saved={() => setEditing(false)}
            />
          )}
        </>
      )}
    </>
  );
}
