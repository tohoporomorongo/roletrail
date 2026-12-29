import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Module,
  Patch,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import { pipeline } from "node:stream/promises";
import { exportData, archive } from "./export.js";
import type { Response } from "express";
import { z } from "zod";
import { verifyPassword } from "../auth/password.js";
import { findCredentials } from "../auth/repository.js";
import {
  COOKIE,
  cookieOptions,
  CurrentUser,
  SessionGuard,
} from "../auth/session.js";
import { checkAttempts, recordFailure } from "../auth/throttle.js";
import { registerInput, type User } from "../auth/types.js";
import { sweepInBackground } from "../storage/objects.js";
import { pool, transaction } from "../database.js";
import { parse } from "../http/input.js";

const preferences = registerInput.pick({ timeZone: true });
const deleteInput = z.strictObject({ password: z.string().min(1).max(128) });

@Controller("api/me")
@UseGuards(SessionGuard)
class AccountController {
  @Patch()
  @Header("Cache-Control", "no-store")
  async preferences(@CurrentUser() user: User, @Body() body: unknown) {
    const { timeZone } = parse(preferences, body);
    const result = await pool.query(
      `UPDATE users SET time_zone=$2 WHERE id=$1
       AND EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=$2)`,
      [user.id, timeZone],
    );

    if (!result.rowCount)
      throw new BadRequestException("Choose a supported time zone");

    return { timeZone };
  }

  @Get("export")
  @Header("Cache-Control", "no-store")
  @Header("Content-Disposition", 'attachment; filename="roletrail.json"')
  async export(@CurrentUser() user: User, @Query("account") expected?: string) {
    // Native download links cannot send the account hint header.
    if (expected !== undefined && expected !== user.id)
      throw new ForbiddenException(
        "Your account changed. Refresh before exporting.",
      );

    return {
      account: { email: user.email, timeZone: user.timeZone },
      ...(await exportData(user.id)),
    };
  }

  @Get("export.zip")
  async download(
    @CurrentUser() user: User,
    @Res() res: Response,
    @Query("account") expected?: string,
  ) {
    const data = await this.export(user, expected);

    res.set({
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="roletrail.zip"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    await pipeline(archive(user.id, data), res);
  }

  // Cascades remove sessions, PDFs, applications, messages and settings.
  @Delete()
  @HttpCode(204)
  async remove(
    @CurrentUser() user: User,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { password } = parse(deleteInput, body);

    await checkAttempts(user.email);

    const found = await findCredentials(user.email);

    if (!(await verifyPassword(password, found?.passwordHash))) {
      await recordFailure(user.email);
      throw new ForbiddenException("Incorrect password");
    }

    await transaction(async (client) => {
      // Wait for concurrent uploads and transfers before listing objects to delete.
      await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
        user.id,
      ]);
      await client.query(
        `INSERT INTO stale_objects
         SELECT object_key, now() FROM resume_versions
         WHERE owner_id = $1 AND object_key IS NOT NULL`,
        [user.id],
      );
      await client.query("DELETE FROM users WHERE id = $1", [user.id]);
    });
    sweepInBackground();
    res.clearCookie(COOKIE, cookieOptions());
  }
}

@Module({ controllers: [AccountController] })
export class AccountModule {}
