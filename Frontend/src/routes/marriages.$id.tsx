import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import {
  Armchair,
  ArrowLeft,
  CalendarDays,
  HeartHandshake,
  LayoutDashboard,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ErrorState, ListSkeleton, RoleBadge } from "@/components/common";
import { PatrikaIntro } from "@/components/patrika-intro";
import { MarriageContext, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { countdown, formatDate } from "@/lib/format";
import { loadMarriage, membership } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/marriages/$id")({
  head: () => ({
    meta: [
      { title: "Marriage — Mandap" },
      {
        name: "description",
        content: "Families, relations and the seating plan for this marriage.",
      },
    ],
  }),
  component: MarriageLayout,
});

/** How long the card plays before it hands over to the page, and how long the hand-over takes. */
const INTRO_PLAY_MS = 5000;
const INTRO_LEAVE_MS = 800;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface NavItem {
  label: string;
  icon: LucideIcon;
  render: (className: string, children: React.ReactNode) => React.ReactNode;
}

function MarriageLayout() {
  const { id } = Route.useParams();
  const { app, user } = useSession();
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
  const value = useMemo(
    () => (marriage && ms ? { marriage, role: ms.role, family: ms.family } : null),
    [marriage, ms],
  );

  // The wedding-card intro plays each time a marriage is opened (not when moving between its tabs).
  const [intro, setIntro] = useState<"play" | "leave" | "off">("off");
  const playedFor = useRef<string | null>(null);
  useIsoLayoutEffect(() => {
    if (!marriage || playedFor.current === id) return;
    playedFor.current = id;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setIntro("play");
  }, [id, marriage]);
  useEffect(() => {
    if (intro === "off") return;
    const t = setTimeout(
      () => setIntro(intro === "play" ? "leave" : "off"),
      intro === "play" ? INTRO_PLAY_MS : INTRO_LEAVE_MS,
    );
    return () => clearTimeout(t);
  }, [intro]);
  const skipIntro = useCallback(() => setIntro((s) => (s === "play" ? "leave" : s)), []);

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
        <ErrorState
          message={
            error === "Marriage not found"
              ? "This marriage does not exist, or you are not part of it."
              : error
          }
          onRetry={() => setAttempt((a) => a + 1)}
        />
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
          {
            label: "Overview",
            icon: LayoutDashboard,
            render: (c, ch) => (
              <Link
                to="/marriages/$id"
                params={{ id }}
                activeOptions={{ exact: true }}
                activeProps={active}
                className={c}
              >
                {ch}
              </Link>
            ),
          },
          {
            label: "Families",
            icon: Users,
            render: (c, ch) => (
              <Link to="/marriages/$id/families" params={{ id }} activeProps={active} className={c}>
                {ch}
              </Link>
            ),
          },
          {
            label: "Relations",
            icon: HeartHandshake,
            render: (c, ch) => (
              <Link
                to="/marriages/$id/relations"
                params={{ id }}
                activeProps={active}
                className={c}
              >
                {ch}
              </Link>
            ),
          },
          {
            label: "Seating",
            icon: Armchair,
            render: (c, ch) => (
              <Link to="/marriages/$id/seating" params={{ id }} activeProps={active} className={c}>
                {ch}
              </Link>
            ),
          },
        ]
      : [
          {
            label: "My family",
            icon: Users,
            render: (c, ch) => (
              <Link
                to="/marriages/$id/families/$familyId"
                params={{ id, familyId: ms.family?.familyId ?? "" }}
                activeProps={active}
                className={c}
              >
                {ch}
              </Link>
            ),
          },
          {
            label: "My seat",
            icon: Armchair,
            render: (c, ch) => (
              <Link to="/marriages/$id/my-seat" params={{ id }} activeProps={active} className={c}>
                {ch}
              </Link>
            ),
          },
        ];

  const tabClass =
    "inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground data-[active=true]:bg-primary data-[active=true]:text-primary-foreground";

  const nav = (className: string, itemClass: string) => (
    <nav aria-label="Marriage sections" className={className}>
      {items.map((it) => (
        <span key={it.label} className="contents">
          {it.render(
            itemClass,
            <>
              <it.icon className="size-4" /> {it.label}
            </>,
          )}
        </span>
      ))}
    </nav>
  );

  return (
    <MarriageContext.Provider value={value}>
      {intro !== "off" ? (
        <PatrikaIntro
          bride={marriage.brideName}
          groom={marriage.groomName}
          date={formatDate(marriage.date)}
          leaving={intro === "leave"}
          onSkip={skipIntro}
        />
      ) : null}
      <div
        className={cn(intro === "play" && "opacity-0", intro === "leave" && "patrika-reveal")}
        aria-hidden={intro === "play" || undefined}
      >
        <div className="border-b" data-print-hide>
          <div className="mx-auto w-full max-w-7xl px-4 pt-6">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <h1 className="heading truncate text-3xl sm:text-4xl">{marriage.title}</h1>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                  <CalendarDays className="size-4" /> {formatDate(marriage.date)}{" "}
                  <span aria-hidden="true">·</span> {countdown(marriage.date)}
                </p>
              </div>
              <RoleBadge role={ms.role} />
            </div>
            {nav("mt-4 flex gap-1 overflow-x-auto pb-3", tabClass)}
          </div>
        </div>
        <div className="mx-auto w-full max-w-7xl px-4 py-6">
          <main className="min-w-0">
            <Outlet />
          </main>
        </div>
      </div>
    </MarriageContext.Provider>
  );
}
