import { z } from "zod";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

function validTimeZone(value: string) {
  // Intl also accepts numeric offsets, which PostgreSQL can interpret with the opposite sign.
  if (!/^[a-z]/i.test(value)) return false;

  try {
    new Intl.DateTimeFormat("en", { timeZone: value });

    return true;
  } catch {
    return false;
  }
}

export const loginInput = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});

export const registerInput = z.strictObject({
  email,
  password: z.string().min(12).max(128),
  timeZone: z.string().max(64).refine(validTimeZone, "Unknown time zone"),
});

const code = z
  .string()
  .transform((value) => value.replace(/\s/g, ""))
  .pipe(z.string().regex(/^\d{8}$/, "Enter the 8-digit code"));

export const codeInput = z.strictObject({ code });
export const resetRequestInput = z.strictObject({ email });
export const resetInput = z.strictObject({
  email,
  code,
  password: registerInput.shape.password,
});

export type LoginInput = z.infer<typeof loginInput>;
export type RegisterInput = z.infer<typeof registerInput>;
export type User = {
  id: string;
  email: string;
  timeZone: string;
  plan: string;
  verified: boolean;
};
