import { redirect } from "next/navigation";

import { DashboardActions, type DashboardRole } from "@/components/xookhub/DashboardActions";
import { StudyRoomCard } from "@/components/xookhub/StudyRoomCard";
import { createClient } from "@/utils/supabase/server";

// Shape of GET /api/v1/rooms's unwrapped `data` array — matches the
// backend's RoomRead schema (src/rooms/schemas.py) field-for-field.
type ApiRoom = {
  id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  created_at: string;
};

// Igual que en rooms/[roomId]/page.tsx: el servicio `api` de docker-compose
// solo usa `expose: ["8000"]` (nunca `ports:`), así que ese puerto no está
// publicado al host. Si este servidor de Next.js corre fuera de Docker (ej.
// `npm run dev` en tu máquina), pasa por Nginx en el puerto 80.
const API_URL = process.env.API_URL ?? "http://localhost";

async function fetchRooms(accessToken: string): Promise<ApiRoom[]> {
  const res = await fetch(`${API_URL}/api/v1/rooms`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    // This is per-user, authenticated data — it must never be cached or
    // shared across requests/users. Next.js's fetch cache defaults to
    // caching indefinitely unless told otherwise.
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`El backend respondió ${res.status}.`);
  }

  const body = await res.json();
  // Every XookHub endpoint wraps its payload as { data, meta, error } —
  // an error object here means the request reached the API but failed
  // logically (e.g. an expired/invalid token), not a network failure.
  if (body.error) {
    throw new Error(body.error.message ?? "El backend devolvió un error.");
  }

  return (body.data ?? []) as ApiRoom[];
}

export default async function DashboardPage() {
  const supabase = await createClient();

  // getUser() revalidates against the Auth server — this is the trust
  // decision. The layout above this page already redirects on no user,
  // so this is defense in depth, not the primary gate (see the comment
  // in app/(dashboard)/layout.tsx).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const role: DashboardRole =
    (user.user_metadata?.role as DashboardRole | undefined) ?? "student";

  // getSession() is ONLY used here to read the raw access_token to forward
  // to the FastAPI backend — the trust decision above already came from
  // getUser(), never from this call (Supabase's own guidance: getSession()
  // reads the local cookie and isn't guaranteed to be revalidated).
  const {
    data: { session },
  } = await supabase.auth.getSession();

  let rooms: ApiRoom[] = [];
  let fetchErrorMessage: string | null = null;

  if (!session) {
    // Shouldn't happen if getUser() above succeeded, but a missing token
    // means we can't call the backend at all — fail into the same error
    // state as a network/backend failure rather than crashing the page.
    fetchErrorMessage = "No se pudo obtener tu sesión. Intenta iniciar sesión de nuevo.";
  } else {
    try {
      rooms = await fetchRooms(session.access_token);
    } catch (err) {
      fetchErrorMessage =
        err instanceof Error
          ? err.message
          : "No se pudieron cargar tus salas de estudio.";
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 sm:px-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Tus salas de estudio
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Continúa donde lo dejaste o crea una sala nueva.
          </p>
        </div>

        <DashboardActions role={role} />
      </header>

      {fetchErrorMessage ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-6 py-10 text-center text-sm text-destructive">
          {fetchErrorMessage}
        </div>
      ) : rooms.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {rooms.map((room) => (
            <StudyRoomCard
              key={room.id}
              id={room.id}
              title={room.name}
              description={room.description ?? "Sin descripción."}
              date={room.created_at}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-24 text-center">
          <p className="text-sm text-muted-foreground">
            {role === "teacher"
              ? "Todavía no has creado ninguna sala."
              : "Todavía no perteneces a ninguna sala."}
          </p>
        </div>
      )}
    </div>
  );
}