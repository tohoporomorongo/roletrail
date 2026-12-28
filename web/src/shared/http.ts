export async function request(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
) {
  const response = await fetch("/api" + path, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);

    throw new Error(
      typeof error?.detail === "string"
        ? error.detail
        : "Could not complete request (" + response.status + ").",
    );
  }

  return response;
}

export async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request(path, undefined, signal)).json();
}
