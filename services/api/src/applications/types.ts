import { z } from "zod";

export const stages = ["Applied", "HR", "Technical", "Final", "Offer"] as const;
export const outcomes = [
  "Active",
  "Rejected",
  "Withdrawn",
  "Accepted",
  "Declined",
] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const instant = z.iso.datetime({ offset: true });

export const fields = z.strictObject({
  company: text(200),
  role: text(200),
  url: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .nullable(),
  description: text(20000).nullable(),
  appliedAt: instant,
  resumeVersionId: z.uuid().nullable(),
  stage: z.enum(stages),
  outcome: z.enum(outcomes),
  nextAction: text(500).nullable(),
});

export type Fields = z.infer<typeof fields>;
export type Changes = { [K in keyof Fields]?: Fields[K] | undefined };

export const applicationInput = fields.extend({
  url: fields.shape.url.default(null),
  description: fields.shape.description.default(null),
  resumeVersionId: fields.shape.resumeVersionId.default(null),
  stage: fields.shape.stage.default("Applied"),
  outcome: fields.shape.outcome.default("Active"),
  nextAction: fields.shape.nextAction.default(null),
  commandId: z.uuid().optional(),
  allowDuplicate: z.boolean().default(false),
});

export const changeInput = z.strictObject({
  version: z.int32().positive(),
  commandId: z.uuid().optional(),
  occurredAt: instant.optional(),
  changes: fields
    .partial()
    .refine((c) => Object.keys(c).length > 0, "Nothing to change"),
});

export const undoInput = z.strictObject({ version: z.int32().positive() });

const count = (fallback: number, min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,6}$/)
    .default(String(fallback))
    .transform(Number)
    .pipe(z.int().min(min).max(max));

export const listInput = z.strictObject({
  limit: count(50, 1, 100),
  offset: count(0, 0, 100000),
  search: text(200).optional(),
  stage: z.enum(stages).optional(),
  outcome: z.enum(outcomes).optional(),
  resumeVersionId: z.uuid().optional(),
  rejectedIn: z
    .string()
    .regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
    .optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export type ApplicationInput = z.infer<typeof applicationInput>;
export type ChangeInput = z.infer<typeof changeInput>;
export type ListInput = z.infer<typeof listInput>;
export type Source = "manual" | "assistant";

export type ApplicationCard = Omit<
  Fields,
  "description" | "appliedAt" | "resumeVersionId"
> & {
  id: string;
  appliedAt: Date;
  version: number;
  resume: {
    id: string;
    versionId: string;
    label: string;
    version: number;
  } | null;
};
export type Application = ApplicationCard & { description: string | null };
export type ApplicationEvent = {
  id: string;
  type: string;
  previous: Changes | null;
  next: Changes;
  source: string;
  occurredAt: Date;
  recordedAt: Date;
  corrected: boolean;
};
export type Receipt = { application: Application; eventId: string | null };
