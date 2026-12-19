import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Link2, Sparkles, Users } from "lucide-react";
import { useEffect } from "react";

import { Logo } from "@/components/common";
import { useDesign } from "@/components/design";
import { HallPreview } from "@/components/floor-plan";
import { Button } from "@/components/ui/button";
import { currentUser, useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Mandap — seat every family at the right table" },
      { name: "description", content: "Invite families with one link, let them enter their own details, and build a wedding seating plan that respects elders, wheelchairs and family tensions." },
      { property: "og:title", content: "Mandap — seat every family at the right table" },
      { property: "og:description", content: "Invite families with one link, let them enter their own details, and build a wedding seating plan in one click." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const POINTS = [
  { icon: Link2, title: "Invite families with one link", text: "Each family gets its own link. Send it on WhatsApp and you are done." },
  { icon: Users, title: "Families enter their own details", text: "The first person to open the link adds who is coming, elders and wheelchair users." },
  { icon: Sparkles, title: "One click builds the seating plan", text: "A plan that respects elders, wheelchairs and family tensions, with reasons you can read." },
];

function Landing() {
  const app = useApp();
  const user = currentUser(app);
  const navigate = useNavigate();
  const { design } = useDesign();
  const split = design === "peacock" || design === "monsoon";

  useEffect(() => {
    if (user) void navigate({ to: "/marriages", replace: true });
  }, [user, navigate]);

  const copy = (
    <div className={cn("flex flex-col gap-6", split ? "items-start text-left" : "items-center text-center")}>
      <p className="eyebrow">Wedding seating planner</p>
      <h1 className={cn("heading text-balance text-5xl sm:text-6xl", split ? "lg:text-7xl" : "max-w-4xl lg:text-8xl")}>
        Seat every family at the <span className="text-primary italic">right table</span>
      </h1>
      <p className={cn("max-w-xl text-lg text-muted-foreground", !split && "mx-auto")}>
        Mandap plans the seating for your wedding hall. Families fill in their own details, and you get a plan for all 40 tables in one click.
      </p>
      <div className={cn("flex flex-wrap gap-3", !split && "justify-center")}>
        <Button asChild size="lg">
          <Link to="/signup">
            Sign up <ArrowRight />
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/login">Log in</Link>
        </Button>
      </div>
    </div>
  );

  const preview = (
    <div className="surface shadow-pop overflow-hidden p-2 sm:p-3">
      <HallPreview className="aspect-[5/4] w-full" />
    </div>
  );

  return (
    <div className="min-h-screen pb-24">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to="/login">Log in</Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/signup">Sign up</Link>
          </Button>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4">
        {split ? (
          <section className="grid items-center gap-10 py-10 lg:grid-cols-[1fr_1.1fr] lg:py-16">
            {copy}
            {preview}
          </section>
        ) : (
          <section className="py-10 lg:py-16">
            {copy}
            <div className="mx-auto mt-12 max-w-4xl">{preview}</div>
          </section>
        )}

        <section className="grid gap-4 py-8 md:grid-cols-3" aria-label="How it works">
          {POINTS.map((p, i) => (
            <div key={p.title} className="surface p-6">
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-full bg-secondary text-secondary-foreground">
                  <p.icon className="size-5" />
                </span>
                <span className="heading text-3xl text-muted-foreground/60">0{i + 1}</span>
              </div>
              <h2 className="heading mt-5 text-2xl">{p.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{p.text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="mx-auto mt-8 w-full max-w-6xl border-t px-4 py-6 text-center text-sm text-muted-foreground">
        One main hall · 40 tables · 400 seats
      </footer>
    </div>
  );
}
