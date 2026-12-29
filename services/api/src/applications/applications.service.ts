import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { violates } from "../database.js";
import { DuplicateException } from "../http/errors.js";
import * as applications from "./repository.js";
import type {
  ApplicationInput,
  ChangeInput,
  Receipt,
  Source,
} from "./types.js";

function explain(error: unknown): never {
  // Covers versions that do not exist and versions of another account.
  if (violates(error, "23503"))
    throw new BadRequestException("Resume version not found");

  if (violates(error, "23505"))
    throw new ConflictException("This request was already processed");

  throw error;
}

// Manual edits and the assistant share these commands and their checks.
@Injectable()
export class ApplicationsService {
  async get(owner: string, id: string) {
    const found = await applications.findApplication(owner, id);

    if (!found) throw new NotFoundException("Application not found");

    return found;
  }

  private async receipt(owner: string, id: string, eventId: string | null) {
    return { application: await this.get(owner, id), eventId };
  }

  async create(
    owner: string,
    input: ApplicationInput,
    source: Source = "manual",
  ): Promise<Receipt> {
    if (input.commandId) {
      const replay = await applications.findByCommand(owner, input.commandId);

      if (replay)
        return this.receipt(owner, replay.applicationId, replay.eventId);
    }

    if (input.url && !input.allowDuplicate) {
      const existing = await applications.findByUrl(owner, input.url);

      if (existing) throw new DuplicateException(existing);
    }

    const created = await applications
      .createApplication(owner, input, source)
      .catch(explain);

    if (!created) throw new BadRequestException("Resume version not found");

    return this.receipt(owner, created.id, created.eventId);
  }

  async change(
    owner: string,
    id: string,
    input: ChangeInput,
    source: Source = "manual",
  ) {
    return this.finish(
      owner,
      id,
      await applications
        .changeApplication(owner, id, input, source)
        .catch(explain),
    );
  }

  async undo(owner: string, id: string, eventId: string, version: number) {
    return this.finish(
      owner,
      id,
      await applications.undoEvent(owner, id, eventId, version),
    );
  }

  private finish(
    owner: string,
    id: string,
    result: Awaited<ReturnType<typeof applications.changeApplication>>,
  ) {
    if (result === "resume")
      throw new BadRequestException("Resume version not found");

    if (result === "missing")
      throw new NotFoundException("Application not found");

    if (result === "stale")
      throw new ConflictException(
        "This application changed. Reload it and try again",
      );

    if (result === "superseded")
      throw new ConflictException("A newer change replaced this update");

    return this.receipt(owner, id, result.eventId);
  }
}
