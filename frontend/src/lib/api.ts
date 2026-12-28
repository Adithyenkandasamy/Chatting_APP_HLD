export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

export function getWsUrl(token: string): string {
  return `${API_BASE.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(token)}`;
}

export async function apiFetch<T>(
  path: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 204) {
    return null as T;
  }

  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    detail?: string | Array<{ loc?: Array<string | number>; msg?: string }>;
  };
  if (!res.ok) {
    let message = body?.error?.message;
    if (!message && Array.isArray(body?.detail) && body.detail.length > 0) {
      const first = body.detail[0];
      const field = first.loc?.[first.loc.length - 1];
      message = field ? `${String(field)}: ${first.msg}` : first.msg;
    } else if (!message && typeof body?.detail === "string") {
      message = body.detail;
    }
    throw new Error(message || `HTTP ${res.status}`);
  }
  return body as T;
}
