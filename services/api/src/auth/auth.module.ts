import { allowedAccount, personal, requirePublicAccounts } from "./personal.js";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Module,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { parse } from "../http/input.js";
import { mailEnabled } from "../mail/mail.js";
import { sendCode, useCode } from "./codes.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  createSession,
  createUser,
  deleteSession,
  findCredentials,
  markVerified,
  replacePassword,
} from "./repository.js";
import {
  COOKIE,
  cookieOptions,
  CurrentUser,
  describeUser,
  SameOriginGuard,
  sessionToken,
  UnverifiedSessionGuard,
} from "./session.js";
import {
  checkTraffic,
  checkAttempts,
  clearFailures,
  recordFailure,
} from "./throttle.js";
import {
  codeInput,
  loginInput,
  registerInput,
  resetInput,
  resetRequestInput,
  type User,
} from "./types.js";

async function signIn(req: Request, res: Response, user: User) {
  const previous = sessionToken(req);

  if (previous) await deleteSession(previous);

  res.cookie(COOKIE, await createSession(user.id), cookieOptions());

  return describeUser(user);
}

function mailFailed(error: unknown) {
  console.error(
    "Email failed",
    error instanceof Error ? error.name : "Unknown error",
  );
}

const wrongCode = () =>
  new BadRequestException("This code is wrong or expired. Request a new one");

@Controller("api/auth")
@UseGuards(SameOriginGuard)
class AuthController {
  @Get("options")
  @Header("Cache-Control", "no-store")
  options() {
    return {
      registration: !personal(),
      passwordReset: !personal() && mailEnabled(),
    };
  }

  @Post("register")
  async register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    requirePublicAccounts();
    await checkTraffic("register", req.ip);

    const input = parse(registerInput, body);
    const user = await createUser(
      input.email,
      await hashPassword(input.password),
      input.timeZone,
    );

    if (!user) throw new ConflictException("This email is already registered");

    // The account exists either way. The next screen can send another code.
    if (mailEnabled()) await sendCode(user, "verify").catch(mailFailed);

    return signIn(req, res, user);
  }

  @Post("login")
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await checkTraffic("login", req.ip);

    const input = parse(loginInput, body);

    await checkAttempts(input.email);

    const found = await findCredentials(input.email);
    const valid = await verifyPassword(input.password, found?.passwordHash);

    if (!found || !valid || !allowedAccount(found.email)) {
      await recordFailure(input.email);
      throw new UnauthorizedException("Incorrect email or password");
    }

    await clearFailures(input.email);

    return signIn(req, res, found);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = sessionToken(req);

    if (token) await deleteSession(token);

    // Express ignores maxAge here and expires the cookie immediately.
    res.clearCookie(COOKIE, cookieOptions());
  }

  @Get("me")
  @Header("Cache-Control", "no-store")
  @UseGuards(UnverifiedSessionGuard)
  me(@CurrentUser() user: User) {
    return describeUser(user);
  }

  @Post("verify")
  @HttpCode(200)
  @UseGuards(UnverifiedSessionGuard)
  async verify(@CurrentUser() user: User, @Body() body: unknown) {
    const { code } = parse(codeInput, body);

    if (!(await useCode(user.id, "verify", code))) throw wrongCode();

    await markVerified(user.id);

    return describeUser({ ...user, verified: true });
  }

  @Post("verify/resend")
  @HttpCode(204)
  @UseGuards(UnverifiedSessionGuard)
  async resend(@CurrentUser() user: User) {
    if (!mailEnabled() || user.verified) return;

    let sent;

    try {
      sent = await sendCode(user, "verify");
    } catch (error) {
      mailFailed(error);
      throw new ServiceUnavailableException(
        "Could not send the email. Try again later",
      );
    }

    if (!sent)
      throw new HttpException("Wait a minute before asking again", 429);
  }

  @Post("reset/request")
  @HttpCode(202)
  async requestReset(@Body() body: unknown, @Req() req: Request) {
    requirePublicAccounts();
    await checkTraffic("reset", req.ip);

    const { email } = parse(resetRequestInput, body);

    if (!mailEnabled())
      throw new ServiceUnavailableException(
        "Password reset is unavailable because email is not set up",
      );

    const user = await findCredentials(email);

    // Not awaited: neither the answer nor its timing reveals an account.
    if (user) sendCode(user, "reset").catch(mailFailed);

    return {};
  }

  @Post("reset")
  @HttpCode(200)
  async reset(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    requirePublicAccounts();

    const input = parse(resetInput, body);
    const user = await findCredentials(input.email);

    if (!user || !(await useCode(user.id, "reset", input.code)))
      throw wrongCode();

    // Ends every session and confirms the email, which the code just proved.
    await replacePassword(user.id, await hashPassword(input.password));
    await clearFailures(input.email);

    return signIn(req, res, { ...user, verified: true });
  }
}

@Module({ controllers: [AuthController] })
export class AuthModule {}
