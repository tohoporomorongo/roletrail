import { BadRequestException, NotFoundException } from "@nestjs/common";
import { z, type ZodType } from "zod";

export function parse<T>(schema: ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);

  if (result.success) return result.data;

  const issue = result.error.issues[0];
  const field = issue?.path.join(".");

  throw new BadRequestException(
    (field ? field + ": " : "") + (issue?.message ?? "Invalid request"),
  );
}

export function uuid(value: string, name: string) {
  if (!z.uuid().safeParse(value).success)
    throw new NotFoundException(name + " not found");

  return value;
}
