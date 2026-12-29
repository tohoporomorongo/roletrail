export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown = null,
  ) {
    super(message);
  }
}

// Kept in this tab only. The API still authorizes exclusively from the session cookie.
let expectedAccount: string | undefined;

export function expectAccount(id: string | undefined) {
  expectedAccount = id;
}

export async function request(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  method = body === undefined ? "GET" : "POST",
) {
  const form = body instanceof FormData;
  const response = await fetch("/api" + path, {
    signal,
    ...(method === "GET" ? {} : { method }),
    headers: {
      ...(expectedAccount && !path.startsWith("/auth/")
        ? { "X-Roletrail-Account": expectedAccount }
        : {}),
      ...(body !== undefined && !form
        ? { "Content-Type": "application/json" }
        : {}),
    },
    ...(body === undefined
      ? {}
      : {
          body: form ? body : JSON.stringify(body),
        }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);

    throw new HttpError(
      typeof error?.detail === "string"
        ? error.detail
        : "Could not complete request (" + response.status + ").",
      response.status,
      error,
    );
  }

  return response;
}

export async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, undefined, signal)).json();
}

export async function send<T>(
  path: string,
  body: unknown,
  method = "POST",
): Promise<T> {
  return (await request(path, body, undefined, method)).json();
}
