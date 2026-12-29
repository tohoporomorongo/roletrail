import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { HttpError, send } from "../../shared/http";
import {
  changeApplication,
  outcomes,
  refreshApplications,
  resumesQuery,
  stages,
  type Application,
  type ApplicationDraft,
  type Receipt,
} from "./api";
import { AttachPdf } from "./Upload";
import { dayIn, dayToInstant } from "./dates";

export function ApplicationForm({
  timeZone,
  close,
  saved,
  current: initial,
  draft,
}: {
  timeZone: string;
  close: () => void;
  saved: (id: string) => void;
  current?: Application;
  draft?: ApplicationDraft;
}) {
  // A background refresh must not move an open form to a newer version.
  const [current] = useState(initial);
  const [today] = useState(() => dayIn(timeZone));
  // One id per open form, so a retried request cannot save twice.
  const [commandId] = useState(() => draft?.commandId ?? crypto.randomUUID());
  const initialDate = current?.appliedAt ?? draft?.appliedAt;
  const day = initialDate ? dayIn(timeZone, new Date(initialDate)) : today;
  const resumes = useQuery(resumesQuery);
  const [resume, setResume] = useState(
    current?.resume?.versionId ?? draft?.resumeVersionId ?? "",
  );
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: ({
      form,
      allowDuplicate,
    }: {
      form: FormData;
      allowDuplicate?: boolean;
    }) => {
      const text = (name: string) => String(form.get(name) ?? "").trim();
      const values = {
        company: text("company"),
        role: text("role"),
        url: text("url") || null,
        description: text("description") || null,
        resumeVersionId: resume || null,
        nextAction: text("nextAction") || null,
        // An unchanged day keeps the exact stored time.
        appliedAt:
          initialDate && text("day") === day
            ? initialDate
            : dayToInstant(text("day"), timeZone),
      };

      return current
        ? changeApplication(current.id, {
            version: current.version,
            commandId,
            changes: values,
          })
        : send<Receipt>("/applications", {
            ...values,
            stage: text("stage"),
            outcome: text("outcome"),
            commandId,
            allowDuplicate,
          });
    },
    onSuccess: async ({ application }) => {
      await refreshApplications(client);
      saved(application.id);
    },
    onError: (error) => {
      if (current && error instanceof HttpError && error.status === 409)
        void refreshApplications(client);
    },
  });
  const existing =
    save.error instanceof HttpError &&
    (save.error.body as { existingId?: string } | null)?.existingId;
  const native = { select: { native: true }, inputLabel: { shrink: true } };

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={() => {
        if (!save.isPending) close();
      }}
      aria-labelledby="application-title"
    >
      <DialogTitle id="application-title">
        {current ? "Edit application" : "Add application"}
      </DialogTitle>
      <DialogContent>
        <form
          id="application"
          className="fields two"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({ form: new FormData(e.currentTarget) });
          }}
        >
          <TextField
            name="company"
            defaultValue={current?.company ?? draft?.company ?? ""}
            label="Company"
            required
            autoFocus
            slotProps={{ htmlInput: { maxLength: 200 } }}
          />
          <TextField
            name="role"
            defaultValue={current?.role ?? draft?.role ?? ""}
            label="Role"
            required
            slotProps={{ htmlInput: { maxLength: 200 } }}
          />
          <TextField
            name="url"
            defaultValue={current?.url ?? draft?.url ?? ""}
            label="Job link"
            type="url"
            className="wide"
            placeholder="https://"
            slotProps={{ htmlInput: { maxLength: 2048 } }}
          />
          <TextField
            name="day"
            label="Applied"
            type="date"
            required
            defaultValue={day}
            slotProps={{
              htmlInput: { max: today },
              inputLabel: { shrink: true },
            }}
          />
          <div className="resume-field">
            <TextField
              name="resume"
              label="Resume"
              select
              value={
                resumes.data?.some((r) =>
                  r.versions.some((v) => v.id === resume),
                )
                  ? resume
                  : ""
              }
              onChange={(e) => setResume(e.target.value)}
              slotProps={native}
              error={!!resumes.error}
              helperText={
                resumes.error ? "Could not load your resumes" : undefined
              }
            >
              <option value="">None</option>
              {resumes.data?.flatMap((r) =>
                r.versions
                  .filter(
                    (v) => !r.archived || v.id === current?.resume?.versionId,
                  )
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {r.label} v{v.version}
                      {r.archived ? " (archived)" : ""}
                    </option>
                  )),
              )}
            </TextField>
            <AttachPdf onAttached={({ versionId }) => setResume(versionId)}>
              Upload PDF
            </AttachPdf>
          </div>
          {!current && (
            <>
              <TextField
                name="stage"
                defaultValue={draft?.stage ?? "Applied"}
                label="Stage"
                select
                slotProps={native}
              >
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </TextField>
              <TextField
                name="outcome"
                defaultValue={draft?.outcome ?? "Active"}
                label="Outcome"
                select
                slotProps={native}
              >
                {outcomes.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </TextField>
            </>
          )}
          <TextField
            name="nextAction"
            defaultValue={current?.nextAction ?? draft?.nextAction ?? ""}
            label="Next step"
            className="wide"
            slotProps={{ htmlInput: { maxLength: 500 } }}
          />
          <TextField
            name="description"
            defaultValue={current?.description ?? ""}
            label="Job description"
            className="wide"
            multiline
            minRows={3}
            maxRows={8}
            slotProps={{ htmlInput: { maxLength: 20000 } }}
          />
        </form>
        {existing ? (
          <Alert
            severity="info"
            action={
              <Button
                color="inherit"
                onClick={() =>
                  save.mutate({
                    form: new FormData(
                      document.getElementById("application") as HTMLFormElement,
                    ),
                    allowDuplicate: true,
                  })
                }
              >
                Add anyway
              </Button>
            }
          >
            You already track this link.{" "}
            <a href={"#applications/" + existing} onClick={close}>
              Open it
            </a>
          </Alert>
        ) : (
          save.error && <Alert severity="error">{save.error.message}</Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" disabled={save.isPending} onClick={close}>
          Cancel
        </Button>
        <Button
          type="submit"
          form="application"
          variant="contained"
          loading={save.isPending}
        >
          {current ? "Save changes" : "Save application"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
