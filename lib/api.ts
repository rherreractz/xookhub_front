import { createClient } from "@/utils/supabase/client";

export interface ApiEnvelope<T> {
  data: T;
  meta: unknown;
  error: { code?: string; message?: string } | null;
}

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

const API_URL = "";

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    throw new ApiError("Tu sesión expiró. Vuelve a iniciar sesión.", 401);
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...init?.headers,
      Authorization: `Bearer ${session.access_token}`,
    },
  });

  let body: ApiEnvelope<T> | null = null;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
  }

  if (!res.ok || body?.error) {
    throw new ApiError(
      body?.error?.message ?? `El servidor respondió ${res.status}.`,
      res.status
    );
  }
  if (body === null) {
    throw new ApiError("Respuesta ilegible del servidor.");
  }
  return body.data;
}

export async function streamConversationMessage(
  conversationId: string,
  content: string,
  handlers: {
    onToken: (delta: string) => void;
    onDone: () => void;
    onError: (message: string) => void;
  }
): Promise<void> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    handlers.onError("Tu sesión expiró. Vuelve a iniciar sesión.");
    return;
  }

  let res: Response;
  try {
    res = await fetch(
      `${API_URL}/api/v1/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ content }),
      }
    );
  } catch {
    handlers.onError("No se pudo conectar con el servidor.");
    return;
  }

  if (!res.ok || !res.body) {
    handlers.onError(`El servidor respondió ${res.status}.`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);

      const eventLine = frame.split("\n").find((l) => l.startsWith("event:"));
      const dataLine = frame.split("\n").find((l) => l.startsWith("data:"));
      const event = eventLine?.replace("event:", "").trim();
      const rawData = dataLine?.replace("data:", "").trim();

      if (event && rawData) {
        try {
          const parsed = JSON.parse(rawData);
          if (event === "token") handlers.onToken(parsed.delta as string);
          else if (event === "done") handlers.onDone();
          else if (event === "error") handlers.onError(parsed.message as string);
        } catch {
        }
      }

      boundary = buffer.indexOf("\n\n");
    }
  }
}