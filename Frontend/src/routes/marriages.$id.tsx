import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { Armchair, ArrowLeft, CalendarDays, HeartHandshake, LayoutDashboard, Users, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { ErrorState, ListSkeleton, RoleBadge } from "@/components/common";
import { useDesign, usesSideNav } from "@/components/design";
import { MarriageContext, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { countdown, formatDate } from "@/lib/format";
import { loadMarriage, membership } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/marriages/$id")({
  head: () => ({
    meta: [
      { title: "Marriage — Mandap" },
      { name: "description", content: "Families, relations and the seating plan for this marriage." },
    ],
  }),
  component: MarriageLayout,
});

interface NavItem {
  label: string;
  icon: LucideIcon;
  render: (className: string, children: React.ReactNode) => React.ReactNode;
}

function MarriageLayout() {
  const { id } = Route.useParams();
  const { app, user } = useSession();
  const { design } = useDesign();
  const side = usesSideNav(design);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    loadMarriage(id).catch((err: Error) => {
      if (live) setError(err.message);
    });
    return () => {
      live = false;
    };
  }, [id, attempt]);

  const loaded = app.loaded.includes(id);
  const marriage = loaded ? app.marriages.find((m) => m.id === id) : undefined;
  const ms = marriage ? membership(app, marriage, user.id) : null;
  const value = useMemo(() => (marriage && ms ? { marriage, role: ms.role, family: ms.family } : null), [marriage, ms]);

  if (!loaded && !error) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-8">
        <ListSkeleton />
      </main>
    );
  }

  if (error && !loaded) {
    return (
      <main className="mx-auto grid w-full max-w-xl gap-4 px-4 py-8">
        <ErrorState message={error === "Marriage not found" ? "This marriage does not exist, or you are not part of it." : error} onRetry={() => setAttempt((a) => a + 1)} />
        <Button asChild variant="outline" className="justify-self-center">
          <Link to="/marriages">
            <ArrowLeft /> Back to My Marriages
          </Link>
        </Button>
      </main>
    );
  }

  if (!marriage || !ms || !value) {
    return (
      <main className="mx-auto grid w-full max-w-xl gap-4 px-4 py-8">
        <ErrorState message="This marriage does not exist, or you are not part of it." />
        <Button asChild variant="outline" className="justify-self-center">
          <Link to="/marriages">
            <ArrowLeft /> Back to My Marriages
          </Link>
        </Button>
      </main>
    );
  }

  const active = { "aria-current": "page" as const, "data-active": "true" };
  const items: NavItem[] =
    ms.role === "organiser"
      ? [
          { label: "Overview", icon: LayoutDashboard, render: (c, ch) => <Link to="/marriages/$id" params={{ id }} activeOptions={{ exact: true }} activeProps={active} className={c}>{ch}</Link> },
          { label: "Families", icon: Users, render: (c, ch) => <Link to="/marriages/$id/families" params={{ id }} activeProps={active} className={c}>{ch}</Link> },
          { label: "Relations", icon: HeartHandshake, render: (c, ch) => <Link to="/marriages/$id/relations" params={{ id }} activeProps={active} className={c}>{ch}</Link> },
          { label: "Seating", icon: Armchair, render: (c, ch) => <Link to="/marriages/$id/seating" params={{ id }} activeProps={active} className={c}>{ch}</Link> },
        ]
      : [
          { label: "My family", icon: Users, render: (c, ch) => <Link to="/marriages/$id/families/$familyId" params={{ id, familyId: ms.family?.familyId ?? "" }} activeProps={active} className={c}>{ch}</Link> },
          { label: "My seat", icon: Armchair, render: (c, ch) => <Link to="/marriages/$id/my-seat" params={{ id }} activeProps={active} className={c}>{ch}</Link> },
        ];

  const tabClass = cn(
    "inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-medium transition-colors",
    design === "ivory"
      ? "border-b-2 border-transparent px-1 py-3 text-muted-foreground hover:text-foreground data-[active=true]:border-foreground data-[active=true]:text-foreground"
      : "rounded-full px-4 py-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground data-[active=true]:bg-primary data-[active=true]:text-primary-foreground",
  );
  const sideClass =
    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground data-[active=true]:bg-primary data-[active=true]:text-primary-foreground";

  const nav = (className: string, itemClass: string) => (
    <nav aria-label="Marriage sections" className={className}>
      {items.map((it) => (
        <span key={it.label} className="contents">
          {it.render(itemClass, (
            <>
              <it.icon className="size-4" /> {it.label}
            </>
          ))}
        </span>
      ))}
    </nav>
  );

  return (
    <MarriageContext.Provider value={value}>
      <div className="border-b" data-print-hide>
        <div className="mx-auto w-full max-w-7xl px-4 pt-6">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <div className="min-w-0">
              <h1 className="heading truncate text-3xl sm:text-4xl">{marriage.title}</h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                <CalendarDays className="size-4" /> {formatDate(marriage.date)} <span aria-hidden="true">·</span> {countdown(marriage.date)}
              </p>
            </div>
            <RoleBadge role={ms.role} />
          </div>
          {nav(cn("mt-4 flex gap-1 overflow-x-auto", design === "ivory" ? "gap-6" : "pb-3", side && "lg:hidden"), tabClass)}
          {side ? <div className="hidden h-5 lg:block" /> : null}
        </div>
      </div>
      <div className={cn("mx-auto w-full max-w-7xl px-4 py-6", side && "lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8")}>
        {side ? <aside className="hidden lg:block" data-print-hide>{nav("surface sticky top-20 grid gap-1 p-2", sideClass)}</aside> : null}
        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </MarriageContext.Provider>
  );
}
