import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Logo } from "@/components/common";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10 pb-24">
      <Link to="/" className="mb-6 self-center" aria-label="Mandap home">
        <Logo />
      </Link>
      <div className="surface p-6 sm:p-8">
        <h1 className="heading text-3xl">{title}</h1>
        {subtitle ? <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p> : null}
        <div className="mt-6">{children}</div>
      </div>
      {footer ? <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div> : null}
    </main>
  );
}

export function DemoNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed bg-muted px-3 py-2 text-xs text-muted-foreground">
      <span className="font-semibold text-foreground">Preview note: </span>
      {children}
    </p>
  );
}
