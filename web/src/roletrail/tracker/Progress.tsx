import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, TextField } from "@mui/material";
import {
  changeApplication,
  outcomes,
  refreshApplications,
  stages,
  type Application,
} from "./api";
import { dayIn, dayToInstant } from "./dates";

// Remounted for every version, so the fields always start from saved values.
export function Progress({
  application,
  timeZone,
}: {
  application: Application;
  timeZone: string;
}) {
  const [today] = useState(() => dayIn(timeZone));
  const [commandId] = useState(() => crypto.randomUUID());
  const [stage, setStage] = useState(application.stage);
  const [outcome, setOutcome] = useState(application.outcome);
  const [day, setDay] = useState(today);
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      changeApplication(application.id, {
        version: application.version,
        commandId,
        occurredAt: dayToInstant(day, timeZone),
        changes: { stage, outcome },
      }),
    onSuccess: () => refreshApplications(client),
  });
  const changed =
    stage !== application.stage || outcome !== application.outcome;
  const slotProps = {
    select: { native: true },
    inputLabel: { shrink: true },
  };

  return (
    <article className="panel">
      <h2>Progress</h2>
      <form
        className="progress"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <TextField
          select
          size="small"
          label="Stage"
          value={stage}
          onChange={(e) => setStage(e.target.value)}
          slotProps={slotProps}
        >
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </TextField>
        <TextField
          select
          size="small"
          label="Outcome"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          slotProps={slotProps}
        >
          {outcomes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </TextField>
        <TextField
          size="small"
          type="date"
          label="Happened on"
          required
          value={day}
          onChange={(e) => setDay(e.target.value)}
          slotProps={{
            htmlInput: { max: today },
            inputLabel: { shrink: true },
          }}
        />
        <Button
          type="submit"
          variant="contained"
          disabled={!changed}
          loading={save.isPending}
        >
          Update
        </Button>
      </form>
      {save.error && <Alert severity="error">{save.error.message}</Alert>}
    </article>
  );
}
