import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { CurrentUser, WorkspaceGuard } from "../auth/session.js";
import type { User } from "../auth/types.js";
import { parse, uuid } from "../http/input.js";
import { ApplicationsService } from "./applications.service.js";
import { listApplications, listEvents } from "./repository.js";
import {
  applicationInput,
  changeInput,
  listInput,
  undoInput,
} from "./types.js";

const applicationId = (value: string) => uuid(value, "Application");

@Controller("api/applications")
@UseGuards(WorkspaceGuard)
class ApplicationsController {
  constructor(
    @Inject(ApplicationsService)
    private readonly applications: ApplicationsService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentUser() user: User, @Query() query: unknown) {
    return listApplications(user.id, user.timeZone, parse(listInput, query));
  }

  @Post()
  create(@CurrentUser() user: User, @Body() body: unknown) {
    return this.applications.create(user.id, parse(applicationInput, body));
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  get(@CurrentUser() user: User, @Param("id") id: string) {
    return this.applications.get(user.id, applicationId(id));
  }

  @Patch(":id")
  change(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.applications.change(
      user.id,
      applicationId(id),
      parse(changeInput, body),
    );
  }

  @Get(":id/events")
  @Header("Cache-Control", "no-store")
  async events(@CurrentUser() user: User, @Param("id") id: string) {
    await this.applications.get(user.id, applicationId(id));

    return listEvents(user.id, id);
  }

  @Post(":id/events/:eventId/undo")
  @HttpCode(200)
  undo(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Param("eventId") eventId: string,
    @Body() body: unknown,
  ) {
    return this.applications.undo(
      user.id,
      applicationId(id),
      uuid(eventId, "Event"),
      parse(undoInput, body).version,
    );
  }
}

@Module({
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
