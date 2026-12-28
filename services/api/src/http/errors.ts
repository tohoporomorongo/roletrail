import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Response } from "express";

@Catch()
export class ApiErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (res.headersSent) return res.end();

    if (error instanceof HttpException)
      return res.status(error.getStatus()).json({ detail: error.message });

    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return res.status(404).json({ detail: "File not found" });

    console.error(
      "Request failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    res.status(500).json({ detail: "Could not load application data" });
  }
}
