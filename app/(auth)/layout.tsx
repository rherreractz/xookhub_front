export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-neutral-950 px-6 py-12">
      {/* Soft ambient glow behind the card — el único toque de firma en
          esta pantalla, sin competir con el formulario. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/4 left-1/2 h-[36rem] w-[36rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-4xl">{children}</div>

      {/* Footer estilo Google: idioma a la izquierda, links a la derecha */}
      <div className="relative z-10 mt-8 flex w-full max-w-4xl flex-col-reverse items-center gap-4 text-xs text-gray-500 sm:flex-row sm:justify-between">
        <span>Español (Latinoamérica)</span>
        <div className="flex gap-6">
          <a href="#" className="hover:text-gray-300">Ayuda</a>
          <a href="#" className="hover:text-gray-300">Privacidad</a>
          <a href="#" className="hover:text-gray-300">Condiciones</a>
        </div>
      </div>
    </div>
  );
}