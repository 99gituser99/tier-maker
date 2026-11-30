export async function requestJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  const method = (init?.method ?? "GET").toUpperCase();

  if (method !== "GET" && method !== "HEAD") {
    const csrfToken = document.cookie
      .split("; ")
      .find((entry) => entry.startsWith("tier-csrf="))
      ?.slice("tier-csrf=".length);

    if (csrfToken) {
      headers.set("X-CSRF-Token", csrfToken);
    }
  }

  const response = await fetch(input, { ...init, headers });
  const payload = (await response.json().catch(() => null)) as
    | { error?: string }
    | T
    | null;

  if (!response.ok) {
    throw new Error(
      (payload as { error?: string } | null)?.error ??
        "Запит завершився помилкою.",
    );
  }

  return payload as T;
}
