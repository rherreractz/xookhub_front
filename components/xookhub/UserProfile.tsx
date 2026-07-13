// Ruta: components/xookhub/UserProfile.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { LogOut, Loader2, User as UserIcon } from "lucide-react";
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
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { createClient } from "@/utils/supabase/client";

const profileSchema = z.object({
  name: z.string().max(120, { message: "Máximo 120 caracteres." }),
});
type ProfileValues = z.infer<typeof profileSchema>;

// Espejo de UserRead (src/users/schemas.py) — solo los campos que esta UI
// necesita.
interface UserProfileData {
  name: string | null;
  email: string;
}

/**
 * Avatar del topbar que abre un menú (Editar perfil / Cerrar sesión), y el
 * Dialog de edición de perfil en sí. Vive junto — el trigger real de la UI
 * es este componente completo, no solo el Dialog.
 */
export function UserProfileMenu() {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    // No hace falta setIsSigningOut(false) — la navegación a /login
    // desmonta este componente de todas formas.
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Cuenta"
            className="size-9 shrink-0 rounded-full bg-primary/80 transition-opacity hover:opacity-90"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="rounded-2xl">
          <DropdownMenuItem onSelect={() => setDialogOpen(true)}>
            <UserIcon />
            Editar perfil
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            disabled={isSigningOut}
            onSelect={(e) => {
              e.preventDefault();
              handleSignOut();
            }}
          >
            {isSigningOut ? <Loader2 className="animate-spin" /> : <LogOut />}
            {isSigningOut ? "Cerrando sesión..." : "Cerrar sesión"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <UserProfileDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  );
}

function UserProfileDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [email, setEmail] = useState<string>("");

  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: "" },
  });

  // Carga los datos actuales cada vez que el modal se abre — evita mostrar
  // datos obsoletos si el perfil se editó en otra pestaña/sesión.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function loadProfile() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const data = await apiFetch<UserProfileData>("/api/v1/users/me");
        if (cancelled) return;
        form.reset({ name: data.name ?? "" });
        setEmail(data.email);
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "No se pudo cargar tu perfil."
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadProfile();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: ProfileValues) {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      // El backend real es PATCH (actualización parcial) — semánticamente
      // más correcto para "solo cambié el nombre" que un PUT completo.
      await apiFetch("/api/v1/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: values.name || null }),
      });
      onOpenChange(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "No se pudo guardar tu perfil."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-3xl bg-popover">
        <DialogHeader>
          <DialogTitle>Tu perfil</DialogTitle>
          <DialogDescription>
            Actualiza tu nombre. Tu correo no se puede cambiar aquí.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : loadError ? (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-muted-foreground">
                  Correo electrónico
                </label>
                <Input
                  value={email}
                  disabled
                  className="rounded-full bg-muted"
                />
              </div>

              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nombre</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Ana Hernández"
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
                  Guardar cambios
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}