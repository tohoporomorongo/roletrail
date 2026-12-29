import { ForbiddenException } from "@nestjs/common";
import { loginInput } from "./types.js";

export function personal() {
  return process.env.ROLETRAIL_PERSONAL === "true";
}

export function ownerEmail() {
  return loginInput.shape.email.parse(process.env.AI_OWNER_EMAIL);
}

export function allowedAccount(email: string) {
  return !personal() || email === ownerEmail();
}

export function requirePublicAccounts() {
  if (personal()) throw new ForbiddenException("This workspace is private");
}

export function validatePersonal() {
  if (!personal()) return;

  if (
    !loginInput.shape.email.safeParse(process.env.AI_OWNER_EMAIL).success ||
    !process.env.AI_SERVICE_TOKEN?.trim() ||
    process.env.COOKIE_SECURE === "false" ||
    process.env.SMTP_URL ||
    process.env.ROLETRAIL_ONLY === "true" ||
    (process.env.BILLING_MODE && process.env.BILLING_MODE !== "off")
  )
    throw new Error(
      "Personal mode requires AI_OWNER_EMAIL, AI_SERVICE_TOKEN, secure cookies, and disabled SMTP, public deployment and billing",
    );
}
