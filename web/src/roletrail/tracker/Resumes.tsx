import { useReadOnly } from "./billing";
import { useState } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { Alert, Button, TextField } from "@mui/material";
import { send } from "../../shared/http";
import { go } from "./route";
import { Archive, ArchiveRestore, FileText } from "lucide-react";
import { previewUrl, resumesQuery, type Resume } from "./api";
import { formatDate } from "./dates";
import { Failure, Loading } from "./State";
import { PdfButton, useUpload } from "./Upload";

function ResumeItem({
  resume,
  timeZone,
}: {
  resume: Resume;
  timeZone: string;
}) {
  const readOnly = useReadOnly();
  const upload = useUpload();
  const client = useQueryClient();
  const archive = useMutation({
    mutationFn: () =>
      send("/resumes/" + resume.id, { archived: !resume.archived }, "PATCH"),
    onSuccess: () => client.invalidateQueries(resumesQuery),
  });

  return (
    <article className="panel resume-item">
      <div className="row between">
        <h2>{resume.label}</h2>
        <div className="row resume-actions">
          <Button
            color="inherit"
            startIcon={
              resume.archived ? (
                <ArchiveRestore size={15} />
              ) : (
                <Archive size={15} />
              )
            }
            disabled={readOnly || upload.isPending}
            loading={archive.isPending}
            onClick={() => archive.mutate()}
          >
            {resume.archived ? "Restore" : "Archive"}
          </Button>
          {!resume.archived && (
            <PdfButton
              name={"New version of " + resume.label}
              disabled={readOnly || archive.isPending}
              loading={upload.isPending}
              onPick={(file) =>
                upload.mutate({ path: `/resumes/${resume.id}/versions`, file })
              }
            >
              New version
            </PdfButton>
          )}
        </div>
      </div>
      {archive.error && <Alert severity="error">{archive.error.message}</Alert>}
      {upload.error && <Alert severity="error">{upload.error.message}</Alert>}
      <ul className="versions">
        {resume.versions.map((v) => (
          <li key={v.id} className="row">
            <FileText size={15} />
            <a
              href={previewUrl({ id: resume.id, version: v.version })}
              target="_blank"
              rel="noreferrer"
            >
              Version {v.version}
            </a>
            {v.applications > 0 && (
              <Button
                size="small"
                onClick={() => go("applications", { resumeVersionId: v.id })}
              >
                {v.applications}{" "}
                {v.applications === 1 ? "application" : "applications"}
              </Button>
            )}
            <small>{formatDate(v.createdAt, timeZone)}</small>
          </li>
        ))}
      </ul>
    </article>
  );
}

export function Resumes({ timeZone }: { timeZone: string }) {
  const { data, error, refetch } = useQuery(resumesQuery);
  const [archived, setArchived] = useState(false);
  const items = data?.filter((r) => !!r.archived === archived) ?? [];
  const [label, setLabel] = useState("");
  const [missing, setMissing] = useState(false);
  const readOnly = useReadOnly();
  const upload = useUpload();

  return (
    <>
      <div className="row between heading">
        <h1>Resumes</h1>
        {(archived || data?.some((r) => r.archived)) && (
          <Button onClick={() => setArchived(!archived)}>
            {archived ? "Back to active" : "View archive"}
          </Button>
        )}
      </div>
      {archived ? (
        <p>
          Archived resumes stay linked to past applications. Restore a resume to
          use it again.
        </p>
      ) : (
        <article className="panel">
          <h2>Add a resume</h2>
          <div className="row add-resume">
            <TextField
              size="small"
              disabled={readOnly}
              label="Name"
              placeholder="Backend"
              value={label}
              error={missing}
              helperText={missing ? "Name the resume first" : undefined}
              slotProps={{ htmlInput: { maxLength: 80 } }}
              onChange={(e) => {
                setLabel(e.target.value);
                setMissing(false);
              }}
            />
            <PdfButton
              name="Resume PDF"
              disabled={readOnly}
              loading={upload.isPending}
              onPick={(file) => {
                if (!label.trim()) return setMissing(true);

                upload.mutate(
                  { path: "/resumes", file, label: label.trim() },
                  { onSuccess: () => setLabel("") },
                );
              }}
            >
              Upload PDF
            </PdfButton>
          </div>
          {upload.error && (
            <Alert severity="error">{upload.error.message}</Alert>
          )}
        </article>
      )}
      {error ? (
        <Failure error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : items.length ? (
        items.map((r) => (
          <ResumeItem key={r.id} resume={r} timeZone={timeZone} />
        ))
      ) : (
        <p className="empty">
          {archived
            ? "No archived resumes."
            : "No active resumes. Upload a PDF or restore one from the archive."}
        </p>
      )}
    </>
  );
}
