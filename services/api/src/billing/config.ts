import { ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";

export const interval = z.enum(["week", "month", "year"]);

export type Interval = z.infer<typeof interval>;

export function sandbox() {
  const mode = process.env.BILLING_MODE || "off";

  if (mode === "off") return false;

  if (mode !== "sandbox")
    throw new ServiceUnavailableException("Unknown billing mode");

  return true;
}

const price = z.string().regex(/^pri_[a-z0-9]{26}$/);
const schema = z.object({
  apiKey: z.string().includes("_sdbx"),
  secret: z.string().min(24),
  clientToken: z.string().regex(/^test_[a-zA-Z0-9_-]+$/),
  portal: z.url({ protocol: /^https$/, hostname: /(^|\.)paddle\.com$/ }),
  prices: z
    .object({ week: price, month: price, year: price })
    .refine((p) => new Set(Object.values(p)).size === 3),
});

export function config() {
  const env = process.env;
  const result = schema.safeParse({
    apiKey: env.PADDLE_API_KEY,
    secret: env.PADDLE_WEBHOOK_SECRET,
    clientToken: env.PADDLE_CLIENT_TOKEN,
    portal: env.PADDLE_PORTAL_URL,
    prices: {
      week: env.PADDLE_WEEK,
      month: env.PADDLE_MONTH,
      year: env.PADDLE_YEAR,
    },
  });

  if (!sandbox() || !result.success)
    throw new ServiceUnavailableException("Sandbox billing is not configured");

  return result.data;
}
