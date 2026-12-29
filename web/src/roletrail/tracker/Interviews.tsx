import { useReadOnly } from "./billing";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, IconButton, TextField } from "@mui/material";
import { Plus, Trash2 } from "lucide-react";
import { request, send } from "../../shared/http";
import { interviewsQuery, refreshApplications, type Interview } from "./api";
import { dayIn, formatTime, localToInstant } from "./dates";
import { Failure, Loading } from "./State";

const native = { select: { native: true }, inputLabel: { shrink: true } };

function Row({ item, timeZone }: { item: Interview; timeZone: string }) {
  const readOnly = useReadOnly();
  const client = useQueryClient();
  const [removing, setRemoving] = useState(false);
  const onSettled = () => refreshApplications(client);
  const change = useMutation({
    mutationFn: (result: string) =>
      send<Interview>(
        "/interviews/" + item.id,
        {
          stage: item.stage,
          scheduledAt: item.scheduledAt,
          note: item.note,
          version: item.version,
          result,
        },
        "PUT",
      ),
    onSettled,
  });
  const remove = useMutation({
    mutationFn: () =>
      request("/interviews/" + item.id, undefined, undefined, "DELETE"),
    onSettled,
  });
  const error = change.error ?? remove.error;

  return (
    <li>
      <span>
        {item.stage} · {formatTime(item.scheduledAt, timeZone)}
        {item.note && <small>{item.note}</small>}
        {error && <small role="alert">{error.message}</small>}
      </span>
      <span className="row">
        {removing ? (
          <>
            <Button color="inherit" onClick={() => setRemoving(false)}>
              Keep
            </Button>
            <Button
              color="error"
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Remove
            </Button>
          </>
        ) : (
          <>
            <TextField
              select
              size="small"
              label="Result"
              value={change.isPending ? change.variables : item.result}
              disabled={readOnly || change.isPending}
              onChange={(e) => change.mutate(e.target.value)}
              slotProps={native}
            >
              {["Pending", "Passed", "Failed", "Cancelled"].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </TextField>
            <IconButton
              disabled={readOnly}
              aria-label={"Remove " + item.stage + " interview"}
              onClick={() => setRemoving(true)}
            >
              <Trash2 size={15} />
            </IconButton>
          </>
        )}
      </span>
    </li>
  );
}

export function Interviews({ id, timeZone }: { id: string; timeZone: string }) {
  const { data, error, refetch } = useQuery(interviewsQuery(id));
  const [adding, setAdding] = useState(false);
  const readOnly = useReadOnly();
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: (form: FormData) =>
      send<Interview>(`/applications/${id}/interviews`, {
        stage: form.get("stage"),
        scheduledAt: localToInstant(String(form.get("time")), timeZone),
        note: String(form.get("note")).trim() || null,
      }),
    onSuccess: async () => {
      await refreshApplications(client);
      setAdding(false);
    },
  });

  return (
    <article className="panel">
      <div className="row between">
        <h2>Interviews</h2>
        {!readOnly && !adding && (
          <Button
            startIcon={<Plus size={15} />}
            onClick={() => setAdding(true)}
          >
            Add interview
          </Button>
        )}
      </div>
      {adding && (
        <form
          className="progress"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(new FormData(e.currentTarget));
          }}
        >
          <TextField
            select
            size="small"
            name="stage"
            label="Interview stage"
            slotProps={native}
          >
            {["HR", "Technical", "Final"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </TextField>
          <TextField
            size="small"
            name="time"
            type="datetime-local"
            label="Date and time"
            required
            defaultValue={dayIn(timeZone) + "T12:00"}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            size="small"
            name="note"
            label="Note"
            slotProps={{ htmlInput: { maxLength: 500 } }}
          />
          <span className="row">
            <Button color="inherit" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="contained" loading={add.isPending}>
              Add
            </Button>
          </span>
        </form>
      )}
      {add.error && <Alert severity="error">{add.error.message}</Alert>}
      {error ? (
        <Failure error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : (
        !!data.length && (
          <ol className="timeline">
            {data.map((i) => (
              <Row key={i.id} item={i} timeZone={timeZone} />
            ))}
          </ol>
        )
      )}
    </article>
  );
}
