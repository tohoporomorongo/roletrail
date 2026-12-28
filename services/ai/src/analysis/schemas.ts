import { z } from "zod";
import { workFormat } from "../shared/catalog.client.js";

export const analysisRequest = z.object({ text: z.string().trim().min(1) });
export const analysis = z.strictObject({
  title: z.string().describe("Advertised job title. Use Unknown if omitted."),
  company: z.string().describe("Hiring company. Use Unknown if omitted."),
  salary_from: z
    .int()
    .nullable()
    .describe("Lower salary bound in whole currency units, or null."),
  salary_to: z
    .int()
    .nullable()
    .describe("Upper salary bound in whole currency units, or null."),
  currency: z
    .string()
    .nullable()
    .describe("ISO 4217 code, or null if missing or ambiguous."),
  format: workFormat
    .nullable()
    .describe("Work arrangement in the posting, or null."),
  skills: z
    .array(z.string())
    .describe(
      "Distinct mandatory technical skills, excluding optional skills.",
    ),
  match: z
    .strictObject({
      score: z
        .int()
        .min(0)
        .max(100)
        .describe("How well the resume demonstrates the job requirements."),
      strengths: z
        .array(z.string())
        .describe("Pair each job requirement with specific resume evidence."),
      gaps: z
        .array(z.string())
        .describe(
          "Missing or partially demonstrated requirements and what remains unverified.",
        ),
    })
    .describe("Evidence-based comparison of this vacancy and resume."),
});
