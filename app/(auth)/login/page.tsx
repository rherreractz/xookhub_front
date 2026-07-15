"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { createClient } from "@/utils/supabase/client";

const loginSchema = z.object({
  email: z.email({ message: "Ingresa un correo válido." }),
  password: z
    .string()
    .min(6, { message: "La contraseña debe tener al menos 6 caracteres." }),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginValues) {
    setServerError(null);
    setIsSubmitting(true);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });

    setIsSubmitting(false);

    if (error) {
      // Deliberately generic — Supabase's own error message can hint at
      // whether an email exists or not; a single message avoids that leak.
      setServerError("Correo o contraseña incorrectos.");
      return;
    }

    // proxy.ts and the dashboard layout both re-check the session
    // server-side; refresh() re-renders the current route's Server
    // Components so they pick up the just-set auth cookies immediately,
    // instead of showing stale (logged-out) state for a beat.
    router.push("/");
    router.refresh();
  }

  return (
    <AuthShell title="Accede a tu cuenta" subtitle="Usa tu cuenta de XookHub">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input
                    type="email"
                    placeholder="Correo electrónico"
                    autoComplete="email"
                    className="rounded-xl border-neutral-700 bg-transparent px-4 py-6 text-white placeholder:text-neutral-500"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input
                    type="password"
                    placeholder="Contraseña"
                    autoComplete="current-password"
                    className="rounded-xl border-neutral-700 bg-transparent px-4 py-6 text-white placeholder:text-neutral-500"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <Link
            href="/forgot-password"
            className="inline-block text-sm text-blue-400 hover:text-blue-300"
          >
            ¿Olvidaste tu contraseña?
          </Link>

          {serverError ? (
            <p role="alert" className="text-sm text-destructive">
              {serverError}
            </p>
          ) : null}

          {/* Fila inferior estilo Google: acción secundaria a la izquierda,
              CTA principal a la derecha. */}
          <div className="flex items-center justify-between pt-4">
            <Link
              href="/register"
              className="text-sm font-medium text-blue-400 hover:text-blue-300"
            >
              Crear cuenta
            </Link>
            <Button
              type="submit"
              size="lg"
              disabled={isSubmitting}
              className="rounded-full bg-[#AEC6CF] px-8 text-neutral-900 hover:bg-[#9ab8c2]"
            >
              {isSubmitting ? "Entrando..." : "Siguiente"}
            </Button>
          </div>
        </form>
      </Form>
    </AuthShell>
  );
}