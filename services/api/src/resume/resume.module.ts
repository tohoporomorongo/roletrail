import { Controller, Get, Module, Inject, Injectable } from "@nestjs/common";
import { getResume } from "./repository.js";

@Injectable()
export class ResumeService {
  read() {
    return getResume();
  }
}

@Controller("api/resume")
class ResumeController {
  constructor(@Inject(ResumeService) private readonly resume: ResumeService) {}
  @Get()
  get() {
    return this.resume.read();
  }
}

@Module({
  controllers: [ResumeController],
  providers: [ResumeService],
  exports: [ResumeService],
})
export class ResumeModule {}
