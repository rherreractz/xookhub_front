import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { UserProfileMenu } from "@/components/xookhub/UserProfile";
import { createClient } from "@/utils/supabase/server";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-6 px-6 py-3 sm:px-10">
          <Link
            href="/"
            className="text-lg font-semibold tracking-tight uppercase text-white"
          >
            XookHub
          </Link>

          {/* Gemini-style pill search — rounded-full plus a muted fill reads
              as "search the workspace" rather than a form field. */}
          <div className="relative ml-auto w-full max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar en tus salas..."
              className="rounded-full bg-muted pl-11 border-transparent"
            />
          </div>

          <UserProfileMenu />
        </div>
      </header>

      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}