import { requestId } from "@roletrail/telemetry";

// Proves to the AI service that a request comes from this API.
export function serviceHeaders(): Record<string, string> {
  const token = process.env.AI_SERVICE_TOKEN;

  const id = requestId();

  return {
    ...(token ? { Authorization: "Bearer " + token } : {}),
    ...(id ? { "X-Request-Id": id } : {}),
  };
}
