import type { RequestHandler } from "express";
import type { Server } from "node:http";

export function requestId(): string | undefined;
export function observeHttp(service: "api" | "ai"): RequestHandler;
export function observeInference<T>(
  provider: string,
  call: () => Promise<T>,
): Promise<T>;
export function listenMetrics(
  port: number,
  host: string,
  probes?: Record<string, () => Promise<boolean>>,
): Promise<Server>;
