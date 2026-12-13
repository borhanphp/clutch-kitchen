export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; status: number };

// Set by <RefreshProvider>: refreshes the page's server data and resolves once it is on screen.
let pageRefresher: (() => Promise<void>) | null = null;

export function setPageRefresher(fn: () => Promise<void>) {
  pageRefresher = fn;
  return () => {
    if (pageRefresher === fn) pageRefresher = null;
  };
}

/**
 * Calls one of our API routes. With refresh: true a successful call also reloads the page's data and only
 * returns once the page shows it, so the caller's "Saving…" lasts until the change is visible and the
 * button cannot be pressed twice in between.
 */
export async function api<T = unknown>(
  url: string,
  options: { method?: string; body?: unknown; refresh?: boolean } = {},
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
      headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    return { ok: false, error: "Network error. Check your connection and try again.", status: 0 };
  }

  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message =
      (data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : null) ??
      (res.status === 401
        ? "Your session has expired. Sign in again."
        : res.status === 403
          ? "You don't have permission to do that."
          : `Request failed (${res.status})`);
    return { ok: false, error: message, status: res.status };
  }
  if (options.refresh) await pageRefresher?.();
  return { ok: true, data: data as T };
}
