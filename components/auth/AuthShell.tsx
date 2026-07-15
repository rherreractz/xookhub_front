import Image from "next/image";
import type { ReactNode } from "react";

import logo from "../../src/images/LOGO Xookhub.png";

export function AuthShell({
  title,
  subtitle,
  children,
  footerLeft,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footerLeft?: ReactNode;
}) {
  return (
    <div className="w-full max-w-6xl rounded-3xl border border-neutral-800 bg-neutral-900 p-12 sm:p-16">
      <div className="grid grid-cols-1 gap-14 md:grid-cols-2 md:gap-20">
        {/* Columna izquierda — logo, título, subtítulo */}
        <div className="flex flex-col items-center text-center md:items-start md:text-left">
          <Image
            src={logo}
            alt="XookHub"
            priority
            className="h-[9.25rem] w-auto object-contain"
          />
          <h1 className="mt-8 text-4xl font-medium text-white sm:text-5xl">
            {title}
          </h1>
          <p className="mt-3 text-base text-gray-400">{subtitle}</p>
          {footerLeft}
        </div>

        {}
        <div className="flex flex-col justify-center gap-8">{children}</div>
      </div>
    </div>
  );
}