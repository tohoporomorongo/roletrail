import { z } from "zod";

export const connection = z.strictObject({
  provider: z.enum(["OpenAI", "Anthropic"]),
  model: z.string(),
  // Explicit, so a lost personal key can never fall back to the server's key.
  keySource: z.enum(["user", "server"]),
});

export const intentRequest = connection.extend({
  text: z.string().min(1).max(4000),
  today: z.iso.date(),
  selected: z.record(z.string(), z.string()).nullable(),
  resumes: z.array(z.string()).max(100),
  attached: z.string().nullable().default(null),
});

export type IntentRequest = z.infer<typeof intentRequest>;

// Plain types only. Providers reject or ignore richer schema keywords.
export const intent = z.strictObject({
  action: z.enum(["create", "update", "undo", "other"]),
  company: z.string().nullable(),
  role: z.string().nullable(),
  url: z.string().nullable(),
  stage: z.enum(["Applied", "HR", "Technical", "Final", "Offer"]).nullable(),
  outcome: z
    .enum(["Active", "Rejected", "Withdrawn", "Accepted", "Declined"])
    .nullable(),
  nextAction: z.string().nullable(),
  date: z.string().nullable().describe("YYYY-MM-DD"),
  resume: z.string().nullable(),
  reply: z.string(),
});

export type Intent = z.infer<typeof intent>;
