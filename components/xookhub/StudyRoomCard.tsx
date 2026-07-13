import Link from "next/link";
import { BookOpen, CalendarDays } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface StudyRoomCardProps {
  /** Room id, used to build the link to the room and to derive its accent. */
  id: string;
  title: string;
  description: string;
  /** ISO date string or Date — usually the room's created_at. */
  date: string | Date;
  className?: string;
}

/**
 * Rotating accent palette, Classroom-style: each room gets a consistent
 * color derived from its id, so a grid of many rooms reads as visually
 * distinct "subjects" instead of a wall of identical gray cards. All five
 * tints stay inside the same Material-3 dark palette (desaturated, calm)
 * rather than introducing arbitrary bright hues.
 */
const ACCENTS = [
  "from-indigo-500/25 to-indigo-500/5 text-indigo-300",
  "from-emerald-500/25 to-emerald-500/5 text-emerald-300",
  "from-amber-500/25 to-amber-500/5 text-amber-300",
  "from-rose-500/25 to-rose-500/5 text-rose-300",
  "from-sky-500/25 to-sky-500/5 text-sky-300",
] as const;

function accentFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return ACCENTS[hash % ACCENTS.length];
}

function formatDate(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(d);
}

export function StudyRoomCard({
  id,
  title,
  description,
  date,
  className,
}: StudyRoomCardProps) {
  const accent = accentFor(id);

  return (
    <Link href={`/rooms/${id}`} className="group block">
      <Card
        className={cn(
          "overflow-hidden py-0 transition-all duration-200",
          "hover:border-ring/40 hover:shadow-lg hover:shadow-black/20",
          className
        )}
      >
        {/* Accent band — the Classroom-style colored header, softened to a
            gradient wash rather than a flat block so it sits quietly on
            dark surfaces. */}
        <div
          className={cn(
            "flex h-24 items-center gap-3 bg-gradient-to-br px-6",
            accent
          )}
        >
          <BookOpen className="size-5 shrink-0" strokeWidth={2} />
          <CardTitle className="truncate text-base font-semibold text-current">
            {title}
          </CardTitle>
        </div>

        <CardHeader className="pt-5">
          <CardDescription className="line-clamp-2 min-h-10">
            {description}
          </CardDescription>
        </CardHeader>

        <CardContent className="flex items-center gap-1.5 pb-5 text-xs text-muted-foreground">
          <CalendarDays className="size-3.5" />
          <span>{formatDate(date)}</span>
        </CardContent>
      </Card>
    </Link>
  );
}