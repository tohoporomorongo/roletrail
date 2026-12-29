import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { z } from "zod";
import { CurrentUser, WorkspaceGuard } from "../auth/session.js";
import type { User } from "../auth/types.js";
import { parse, uuid } from "../http/input.js";
import * as resumes from "./repository.js";

const labelInput = z.object({ label: z.string().trim().min(1).max(80) });

// Guards run before interceptors, so anonymous uploads are never buffered.
const upload = () =>
  UseInterceptors(
    FileInterceptor("file", {
      limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 1,
        fieldSize: 1024,
      },
    }),
  );

function pdf(file: { buffer: Buffer } | undefined) {
  const content = file?.buffer;

  if (
    !content?.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
    !content.subarray(-1024).includes("%%EOF")
  )
    throw new BadRequestException("Attach a valid PDF file");

  return content;
}

const missing = () => new NotFoundException("Resume not found");

@Controller("api/resumes")
@UseGuards(WorkspaceGuard)
class ResumesController {
  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentUser() user: User) {
    return resumes.listResumes(user.id);
  }

  @Post()
  @upload()
  create(
    @CurrentUser() user: User,
    @Body() body: unknown,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const content = pdf(file);

    return resumes.createResume(
      user.id,
      parse(labelInput, body).label,
      content,
    );
  }

  @Patch(":id")
  async archive(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const { archived } = parse(z.strictObject({ archived: z.boolean() }), body);

    if (!(await resumes.archiveResume(user.id, uuid(id, "Resume"), archived)))
      throw missing();

    return { archived };
  }

  @Post(":id/versions")
  @upload()
  async addVersion(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const added = await resumes.addVersion(
      user.id,
      uuid(id, "Resume"),
      pdf(file),
    );

    if (!added) throw missing();

    return added;
  }

  @Get(":id/versions/:version/preview")
  async preview(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Param("version") version: string,
    @Res() res: Response,
  ) {
    if (!/^[1-9]\d{0,8}$/.test(version)) throw missing();

    const content = await resumes.readVersion(
      user.id,
      uuid(id, "Resume"),
      Number(version),
    );

    if (!content) throw missing();

    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline; filename=resume.pdf",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(content);
  }
}

@Module({ controllers: [ResumesController] })
export class ResumesModule {}
