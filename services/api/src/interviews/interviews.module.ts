import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Module,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import { ApplicationsModule } from "../applications/applications.module.js";
import { ApplicationsService } from "../applications/applications.service.js";
import { CurrentUser, WorkspaceGuard } from "../auth/session.js";
import type { User } from "../auth/types.js";
import { parse, uuid } from "../http/input.js";
import * as interviews from "./repository.js";

const missing = () => new NotFoundException("Interview not found");

@Controller("api")
@UseGuards(WorkspaceGuard)
class InterviewsController {
  constructor(
    @Inject(ApplicationsService)
    private readonly applications: ApplicationsService,
  ) {}

  @Get("interviews/upcoming")
  @Header("Cache-Control", "no-store")
  upcoming(@CurrentUser() user: User) {
    return interviews.listUpcoming(user.id);
  }

  @Get("applications/:id/interviews")
  @Header("Cache-Control", "no-store")
  async list(@CurrentUser() user: User, @Param("id") id: string) {
    await this.applications.get(user.id, uuid(id, "Application"));

    return interviews.listInterviews(user.id, id);
  }

  @Post("applications/:id/interviews")
  async create(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const input = parse(interviews.interviewInput, body);

    await this.applications.get(user.id, uuid(id, "Application"));

    return interviews.createInterview(user.id, id, input);
  }

  @Put("interviews/:id")
  async change(
    @CurrentUser() user: User,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const input = parse(interviews.interviewChange, body);
    const changed = await interviews.changeInterview(
      user.id,
      uuid(id, "Interview"),
      input,
    );

    if (changed) return changed;

    if (!(await interviews.interviewExists(user.id, id))) throw missing();

    throw new ConflictException(
      "This interview changed. Reload it and try again",
    );
  }

  @Delete("interviews/:id")
  @HttpCode(204)
  async remove(@CurrentUser() user: User, @Param("id") id: string) {
    if (!(await interviews.deleteInterview(user.id, uuid(id, "Interview"))))
      throw missing();
  }
}

@Module({
  imports: [ApplicationsModule],
  controllers: [InterviewsController],
})
export class InterviewsModule {}
