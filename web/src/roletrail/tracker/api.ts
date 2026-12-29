import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { read, send } from "../../shared/http";

export const stages = ["Applied", "HR", "Technical", "Final", "Offer"];
export const outcomes = [
  "Active",
  "Rejected",
  "Withdrawn",
  "Accepted",
  "Declined",
];
export const pageSize = 50;

export type User = {
  id: string;
  email: string;
  timeZone: string;
  verified: boolean;
};
export type Resume = {
  id: string;
  label: string;
  archived: boolean;
  versions: {
    id: string;
    version: number;
    createdAt: string;
    applications: number;
  }[];
};
export type Card = {
  id: string;
  company: string;
  role: string;
  url: string | null;
  appliedAt: string;
  stage: string;
  outcome: string;
  nextAction: string | null;
  version: number;
  resume: {
    id: string;
    versionId: string;
    label: string;
    version: number;
  } | null;
};
export type Application = Card & { description: string | null };
export type Changes = Partial<
  Record<
    | "company"
    | "role"
    | "url"
    | "description"
    | "appliedAt"
    | "resumeVersionId"
    | "stage"
    | "outcome"
    | "nextAction",
    string | null
  >
>;
export type ApplicationEvent = {
  id: string;
  type: string;
  previous: Changes | null;
  next: Changes;
  source: string;
  occurredAt: string;
  corrected: boolean;
};
export type Receipt = { application: Application; eventId: string | null };
export type Analytics = {
  from: string;
  to: string;
  cohort: {
    total: number;
    offers: number;
    outcomes: Record<string, number>;
    losses: Record<string, number>;
  };
  interviews: Record<
    string,
    { passed: number; failed: number; pending: number }
  >;
  activity: { month: string; applied: number; rejected: number }[];
  resumes: {
    versionId: string;
    label: string;
    version: number;
    applications: number;
    progressed: number;
    technical: number;
    offers: number;
  }[];
};
export type Interview = {
  id: string;
  applicationId: string;
  stage: string;
  scheduledAt: string;
  result: string;
  note: string | null;
  version: number;
};
export type Upcoming = Interview & Pick<Card, "company" | "role">;
export type Connection = {
  unavailable?: boolean;
  provider: string;
  model: string;
  keyHint: string | null;
};
export type Models = {
  providers: {
    provider: string;
    serverKey: boolean;
    userKey: boolean;
    models: { id: string; name: string }[];
  }[];
};
export type Choice = Pick<
  Card,
  "id" | "company" | "role" | "stage" | "version"
>;
export type ApplicationDraft = Changes & { commandId: string };
export type Reply = {
  draft?: ApplicationDraft;
  kind: "changed" | "created" | "undone" | "choose" | "message";
  text: string;
  application?: Choice;
  eventId?: string | null;
  choices?: (Choice & { appliedDay?: string; resumeName?: string | null })[];
  change?: { changes: Changes; occurredAt: string };
};
export type Exchange = { requestId: string; content: string; reply: Reply };

const get = <T>(key: unknown[], path: string) =>
  queryOptions({
    queryKey: key,
    queryFn: ({ signal }) => read<T>(path, signal),
  });

export const userQuery = get<User | null>(["user"], "/auth/me");
export const resumesQuery = get<Resume[]>(["resumes"], "/resumes");
export const modelsQuery = get<Models>(["models"], "/ai/models");
export const connectionQuery = get<{ connection: Connection | null }>(
  ["connection"],
  "/me/ai-connection",
);
export const messagesQuery = get<Exchange[]>(
  ["messages"],
  "/assistant/messages",
);
export const analyticsQuery = (months: string) =>
  get<Analytics>(
    ["applications", "analytics", months],
    "/analytics?months=" + months,
  );

export const applicationsQuery = (query: string, page = 0, limit = pageSize) =>
  get<{ items: Card[]; total: number }>(
    ["applications", "list", query, page, limit],
    `/applications?limit=${limit}&offset=${page * limit}${query && "&" + query}`,
  );

export const applicationQuery = (id: string) =>
  get<Application>(
    ["applications", "detail", id],
    "/applications/" + encodeURIComponent(id),
  );

export const eventsQuery = (id: string) =>
  get<ApplicationEvent[]>(
    ["applications", "events", id],
    `/applications/${encodeURIComponent(id)}/events`,
  );

export const interviewsQuery = (id: string) =>
  get<Interview[]>(
    ["applications", "interviews", id],
    `/applications/${encodeURIComponent(id)}/interviews`,
  );

export const upcomingQuery = get<Upcoming[]>(
  ["applications", "upcoming"],
  "/interviews/upcoming",
);

// Lists, details, timelines and reports all depend on applications.
export const refreshApplications = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: ["applications"] }),
    client.invalidateQueries(resumesQuery),
  ]);

export const changeApplication = (
  id: string,
  body: {
    version: number;
    commandId: string;
    occurredAt?: string;
    changes: Changes;
  },
) => send<Receipt>("/applications/" + id, body, "PATCH");

export const undoEvent = (id: string, eventId: string, version: number) =>
  send<Receipt>(`/applications/${id}/events/${eventId}/undo`, { version });

export const previewUrl = (resume: { id: string; version: number }) =>
  `/api/resumes/${resume.id}/versions/${resume.version}/preview`;

let leaving = false;

// For a deliberate exit. An expired session keeps the address, so signing in
// again returns to the same page.
export function forget(client: QueryClient) {
  leaving = true;
  client.setQueryData(userQuery.queryKey, null);
}

// Call after the workspace unmounts. Earlier, its open pages would react to
// the new address or the empty cache by loading again without a session.
export function dropPrivateData(client: QueryClient) {
  if (leaving)
    history.replaceState(null, "", location.pathname + location.search);

  leaving = false;
  client.removeQueries({
    predicate: ({ queryKey }) =>
      queryKey[0] !== userQuery.queryKey[0] && queryKey[0] !== "auth-options",
  });
}
