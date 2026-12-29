import { useReadOnly } from "./billing";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button } from "@mui/material";
import {
  eventsQuery,
  refreshApplications,
  undoEvent,
  type Application,
  type ApplicationEvent,
  type Changes,
} from "./api";
import { formatDate } from "./dates";
import { Failure, Loading } from "./State";

const labels: Record<string, string> = {
  company: "Company",
  role: "Role",
  url: "Job link",
  description: "Job description",
  appliedAt: "Applied",
  resumeVersionId: "Resume",
  stage: "Stage",
  outcome: "Outcome",
  nextAction: "Next step",
};
const long = ["url", "description", "resumeVersionId"];

function describe(event: ApplicationEvent, timeZone: string) {
  if (event.type === "created")
    return [event.next.stage, event.next.outcome].filter(Boolean).join(" · ");

  return Object.entries(event.next)
    .map(([name, value]) => {
      if (long.includes(name))
        return labels[name] + (value ? " changed" : " removed");

      const before = event.previous?.[name as keyof Changes];
      const show = (v?: string | null) =>
        !v ? "none" : name === "appliedAt" ? formatDate(v, timeZone) : v;

      return `${labels[name] ?? name}: ${show(before)} → ${show(value)}`;
    })
    .join(" · ");
}

const titles: Record<string, string> = {
  created: "Application added",
  updated: "Updated",
  undone: "Undo",
};

export function Timeline({
  application,
  timeZone,
}: {
  application: Application;
  timeZone: string;
}) {
  const readOnly = useReadOnly();
  const client = useQueryClient();
  const { id, version } = application;
  const { data, error, refetch } = useQuery(eventsQuery(id));
  const undo = useMutation({
    mutationFn: (eventId: string) => undoEvent(id, eventId, version),
    onSettled: () => refreshApplications(client),
  });
  const now: Changes = {
    ...application,
    resumeVersionId: application.resume?.versionId ?? null,
  };
  const undoable = (e: ApplicationEvent) =>
    e.type === "updated" &&
    !e.corrected &&
    Object.entries(e.next).every(([k, v]) => now[k as keyof Changes] === v);

  return (
    <article className="panel">
      <h2>Timeline</h2>
      {undo.error && <Alert severity="error">{undo.error.message}</Alert>}
      {error ? (
        <Failure error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : (
        <ol className="timeline">
          {data.map((e) => (
            <li key={e.id} className={e.corrected ? "corrected" : ""}>
              <span>
                {titles[e.type] ?? e.type}
                {e.source === "assistant" && " by assistant"}
                <small>{describe(e, timeZone)}</small>
              </span>
              <span className="row">
                {undoable(e) && (
                  <Button
                    size="small"
                    disabled={readOnly || undo.isPending}
                    onClick={() => undo.mutate(e.id)}
                  >
                    Undo
                  </Button>
                )}
                <small>
                  {e.corrected ? "Undone" : formatDate(e.occurredAt, timeZone)}
                </small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
