import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-6 py-12">
      {/* Soft ambient glow behind the card — the one quiet signature touch
          for this screen, echoing the accent bands on the dashboard's
          StudyRoomCard without competing with the form itself. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/4 left-1/2 h-[36rem] w-[36rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
      />

      <Link
        href="/"
        className="relative z-10 mb-8 text-xl font-semibold tracking-tight"
      >
        Xook<span className="text-primary">Hub</span>
      </Link>

      <div className="relative z-10 w-full max-w-sm">{children}</div>
    </div>
  );
}