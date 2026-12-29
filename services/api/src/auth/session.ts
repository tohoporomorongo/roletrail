import { personal, allowedAccount } from "./personal.js";
import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import type { CookieOptions, Request } from "express";
import { requireAccess } from "../billing/access.js";
import { mailEnabled } from "../mail/mail.js";
import { findSession, SESSION_DAYS } from "./repository.js";
import type { User } from "./types.js";

export const COOKIE = personal()
  ? "roletrail_personal"
  : process.env.ROLETRAIL_STORAGE_DEMO === "true"
    ? "roletrail_storage_demo"
    : process.env.ROLETRAIL_MAIL_DEMO === "true"
      ? "roletrail_mail_demo"
      : "roletrail_session";

export function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE !== "false",
    path: "/api",
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function sessionToken(req: Request) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=", 2);

    if (name === COOKIE && value) return value;
  }
}

function sameOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return true;

  const site = req.get("sec-fetch-site");

  if (site) return site === "same-origin";

  const origin = req.get("origin");

  // Non-browser clients send neither header and carry no ambient cookies.
  if (!origin) return true;

  try {
    return new URL(origin).host === req.get("host");
  } catch {
    return false;
  }
}

function requireSameOrigin(req: Request) {
  if (!sameOrigin(req))
    throw new ForbiddenException("Cross-origin request rejected");
}

@Injectable()
export class SameOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    requireSameOrigin(context.switchToHttp().getRequest<Request>());

    return true;
  }
}

const users = new WeakMap<Request, User>();

async function authenticate(context: ExecutionContext) {
  const req = context.switchToHttp().getRequest<Request>();

  requireSameOrigin(req);

  const token = sessionToken(req);
  const user = token ? await findSession(token) : undefined;

  if (!user || !allowedAccount(user.email))
    throw new UnauthorizedException("Sign in to continue");

  // A different tab may have replaced the browser cookie. This hint can only deny access.
  const expected = req.get("X-Roletrail-Account");

  if (expected && expected !== user.id)
    throw new ForbiddenException(
      "Your account changed. Refresh before continuing.",
    );

  users.set(req, user);

  return user;
}

// Without a mail server nobody could confirm an address, so it is not required.
const confirmed = (user: User) => user.verified || !mailEnabled();

export const describeUser = (user: User) => ({
  id: user.id,
  email: user.email,
  timeZone: user.timeZone,
  plan: user.plan,
  verified: confirmed(user),
});

@Injectable()
export class SessionGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    if (!confirmed(await authenticate(context)))
      throw new ForbiddenException("Confirm your email to continue");

    return true;
  }
}

@Injectable()
export class WorkspaceGuard extends SessionGuard {
  override async canActivate(context: ExecutionContext) {
    await super.canActivate(context);

    const req = context.switchToHttp().getRequest<Request>();

    if (!["GET", "HEAD"].includes(req.method))
      await requireAccess(users.get(req)!.id);

    return true;
  }
}

// Only for reading the account state and confirming the email.
@Injectable()
export class UnverifiedSessionGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    await authenticate(context);

    return true;
  }
}

// The owner always comes from the session, never from client input.
export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    users.get(context.switchToHttp().getRequest<Request>()),
);
