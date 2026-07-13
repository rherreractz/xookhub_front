"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, Loader2, Plus } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";

export type DashboardRole = "student" | "teacher";

const createRoomSchema = z.object({
  name: z.string().min(2, { message: "Ponle un nombre a la sala." }),
  description: z.string().optional(),
});
type CreateRoomValues = z.infer<typeof createRoomSchema>;

const joinRoomSchema = z.object({
  inviteCode: z
    .string()
    .length(6, { message: "El código debe tener 6 caracteres." }),
});
type JoinRoomValues = z.infer<typeof joinRoomSchema>;

// Espejo de RoomRead (src/rooms/schemas.py) — solo necesitamos el id para
// redirigir a la sala recién creada/unida.
interface RoomRef {
  id: string;
}

/**
 * Role-conditional call-to-action for the dashboard header. Lives in a
 * Client Component (not the Server Component page.tsx that renders it)
 * because the Dialog needs open/close and form state — `role` is the only
 * thing that needs to cross the server/client boundary, and it's a plain
 * string, so it passes down cleanly as a prop.
 */
export function DashboardActions({}: { role: DashboardRole }) {
  // Antes mostraba SOLO uno u otro según `role` (student/teacher) — pero
  // ese campo es cosmético (vive solo en Supabase, el backend no lo usa
  // para nada de permisos). El rol real que importa es OWNER/MEMBER, que
  // es POR SALA, no global: quien crea una sala es su OWNER sin importar
  // si es "maestro" o "alumno", y cualquiera puede querer unirse a la sala
  // de alguien más independientemente de ese campo. Ambos botones quedan
  // disponibles siempre. `role` se deja como prop por si se retoma algún
  // uso cosmético (ej. distinto texto de bienvenida), pero ya no decide
  // qué acción se muestra.
  return (
    <div className="flex gap-2">
      <JoinRoomDialog />
      <CreateRoomDialog />
    </div>
  );
}

function CreateRoomDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<CreateRoomValues>({
    resolver: zodResolver(createRoomSchema),
    defaultValues: { name: "", description: "" },
  });

  async function onSubmit(values: CreateRoomValues) {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const room = await apiFetch<RoomRef>("/api/v1/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // El backend acepta description vacío como null implícitamente al
        // desestructurar el body — enviamos undefined si el campo quedó
        // vacío para no persistir una cadena vacía como "descripción".
        body: JSON.stringify({
          name: values.name,
          description: values.description || undefined,
        }),
      });
      form.reset();
      setOpen(false);
      // Directo a la sala recién creada — es la que el usuario acaba de
      // pedir, tiene más sentido que quedarse en el dashboard y hacer que
      // busque su propia tarjeta nueva.
      router.push(`/rooms/${room.id}`);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "No se pudo crear la sala."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" className="rounded-full">
          <Plus />
          Crear nueva sala
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-3xl bg-popover">
        <DialogHeader>
          <DialogTitle>Crear nueva sala</DialogTitle>
          <DialogDescription>
            Dale un nombre y una breve descripción a tu sala de estudio.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nombre de la sala</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Cálculo II"
                      className="rounded-full"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descripción (opcional)</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Integrales, series y ecuaciones diferenciales."
                      className="rounded-full"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {submitError ? (
              <p role="alert" className="text-sm text-destructive">
                {submitError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="submit"
                className="w-full rounded-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? <Loader2 className="animate-spin" /> : null}
                Crear sala
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function JoinRoomDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<JoinRoomValues>({
    resolver: zodResolver(joinRoomSchema),
    defaultValues: { inviteCode: "" },
  });

  async function onSubmit(values: JoinRoomValues) {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const room = await apiFetch<RoomRef>("/api/v1/rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: values.inviteCode }),
      });
      form.reset();
      setOpen(false);
      router.push(`/rooms/${room.id}`);
    } catch (err) {
      // El backend ya da mensajes específicos y seguros para mostrar tal
      // cual ("Código de invitación inválido.", "Ya eres miembro de esta
      // sala.") — no hace falta genericizarlos aquí.
      setSubmitError(
        err instanceof Error ? err.message : "No se pudo unir a la sala."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" variant="secondary" className="rounded-full">
          <LogIn />
          Unirse a una sala
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-3xl bg-popover">
        <DialogHeader>
          <DialogTitle>Unirse a una sala</DialogTitle>
          <DialogDescription>
            Pide el código de invitación a tu maestro o a un compañero.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="inviteCode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Código de invitación</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="A7X9P2"
                      maxLength={6}
                      autoCapitalize="characters"
                      autoComplete="off"
                      className="rounded-full text-center tracking-[0.3em] uppercase"
                      {...field}
                      // Mayúsculas mientras el usuario escribe, no solo al
                      // enviar — coincide con cómo se ve el código cuando
                      // el owner lo genera y comparte.
                      onChange={(e) =>
                        field.onChange(e.target.value.toUpperCase())
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {submitError ? (
              <p role="alert" className="text-sm text-destructive">
                {submitError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="submit"
                className="w-full rounded-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? <Loader2 className="animate-spin" /> : null}
                {isSubmitting ? "Uniéndote..." : "Unirse"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}