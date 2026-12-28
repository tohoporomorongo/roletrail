import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { ZodType } from "zod";
import { searchFilters } from "./search.js";
import { vacancyInput, vacancyUpdate } from "./types.js";
import { VacanciesService } from "./vacancies.service.js";

function id(value: string) {
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 2147483647)
    throw new NotFoundException("Vacancy not found");
  return Number(value);
}

function input<T>(req: Request, schema: ZodType<T>) {
  if (!req.is("application/json"))
    throw new UnsupportedMediaTypeException("Expected application/json");
  const result = schema.safeParse(req.body);
  if (!result.success) throw new BadRequestException("Invalid vacancy data");
  return result.data;
}

function filters(query: unknown) {
  const result = searchFilters.safeParse(query);
  if (!result.success)
    throw new BadRequestException(result.error.issues[0]?.message);
  return result.data;
}

@Controller()
export class VacanciesController {
  constructor(
    @Inject(VacanciesService) private readonly jobs: VacanciesService,
  ) {}

  @Get("internal/vacancies")
  list(@Query() query: unknown) {
    return this.jobs.list(filters(query));
  }

  @Get("api/vacancies")
  cards(@Query() query: unknown) {
    return this.jobs.cards(filters(query));
  }

  @Get("api/vacancies/:id")
  async get(
    @Param("id") value: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { job, status } = await this.jobs.get(id(value));
    res.setHeader("X-Cache", status);
    if (!job) throw new NotFoundException("Vacancy not found");
    return job;
  }

  @Post("api/vacancies")
  create(@Req() req: Request) {
    return this.jobs.create(input(req, vacancyInput));
  }

  @Put("api/vacancies/:id")
  update(@Param("id") value: string, @Req() req: Request) {
    return this.jobs.update(id(value), input(req, vacancyUpdate));
  }

  @Delete("api/vacancies/:id")
  @HttpCode(204)
  remove(@Param("id") value: string) {
    return this.jobs.remove(id(value));
  }
}
