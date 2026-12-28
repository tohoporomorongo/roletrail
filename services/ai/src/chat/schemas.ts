import { z } from "zod";
import { workFormat } from "../shared/catalog.client.js";

export const chatRequest = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1),
      }),
    )
    .min(1),
});

export type Messages = z.infer<typeof chatRequest>["messages"];

export const searchArgs = z.strictObject({
  title: z
    .string()
    .nullable()
    .describe("Literal job title fragment, e.g. Node.js."),
  keyword: z
    .string()
    .nullable()
    .describe("Search the job description or company name."),
  city: z.string().nullable(),
  format: workFormat.nullable(),
  currency: z.enum(["AUD", "USD", "EUR"]).nullable(),
  period: z.enum(["year", "month"]).nullable(),
  salary_min: z
    .int()
    .nonnegative()
    .nullable()
    .describe("Minimum pay in whole currency units."),
  salary_max: z
    .int()
    .nonnegative()
    .nullable()
    .describe("Maximum pay in whole currency units."),
  starting_salary: z
    .boolean()
    .describe(
      "True to constrain starting pay, false to match overlapping ranges.",
    ),
});
