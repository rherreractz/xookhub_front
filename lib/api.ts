// Ruta: lib/api.ts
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

// El servicio `api` de docker-compose solo usa `expose: ["8000"]` (nunca
// `ports:`), así que ese puerto no está publicado al host. Desde el
// navegador hay que pasar por Nginx (puerto 80), que reenvía todo bajo
// /api/ tal cual al backend real.
const API_URL = "";

/**
 * fetch autenticado para Client Components: adjunta el JWT de sesión y
 * desenvuelve el envelope { data, meta, error } que usan todos los
 * endpoints de XookHub.
 */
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
    // Non-JSON body (proxy error page, empty 5xx…) — fall through.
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