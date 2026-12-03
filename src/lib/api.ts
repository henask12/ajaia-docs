/** Error thrown for non-2xx responses; keeps the status and JSON body for callers that need them. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly data: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Tiny fetch wrapper: JSON in/out, throws ApiError on non-2xx. */
export async function api<T>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "content-type": "application/json", ...headers } : headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError((data.error as string | undefined) ?? `Request failed (${res.status})`, res.status, data);
  }
  return data as T;
}
