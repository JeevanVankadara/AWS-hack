import { Link, createFileRoute } from "@tanstack/react-router";
import { CalendarDays, Heart, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { EmptyState, RoleBadge } from "@/components/common";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { countdown, formatDate } from "@/lib/format";
import { becomeOrganiser, loadMarriage, marriageStats, membership } from "@/lib/store";
import { cn } from "@/lib/utils";

type Show = "all" | "organising" | "invited";

export const Route = createFileRoute("/marriages/")({
  validateSearch: (search: Record<string, unknown>): { show?: Show } => {
    const show = search["show"];
    return show === "organising" || show === "invited" ? { show } : {};
  },
  head: () => ({
    meta: [
      { title: "My Marriages — Mandap" },
      { name: "description", content: "The marriages you organise and the ones your family is invited to." },
      { property: "og:title", content: "My Marriages — Mandap" },
      { property: "og:description", content: "The marriages you organise and the ones your family is invited to." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyMarriages,
});

const CHIPS: Array<{ id: Show; label: string }> = [
  { id: "all", label: "All" },
  { id: "organising", label: "Organising" },
  { id: "invited", label: "Invited" },
];

function MyMarriages() {
  const { app, user } = useSession();
  const show = Route.useSearch().show ?? "all";

  const mine = app.marriages
    .map((m) => ({ m, ms: membership(app, m, user.id) }))
    .filter((x): x is { m: typeof x.m; ms: NonNullable<typeof x.ms> } => x.ms !== null)
    .sort((a, b) => a.m.date.localeCompare(b.m.date));
  // Family counts on organiser cards need each marriage's families.
  const toLoad = mine.filter(({ m, ms }) => ms.role === "organiser" && !app.loaded.includes(m.id)).map(({ m }) => m.id).join(",");
  useEffect(() => {
    if (!toLoad) return;
    for (const id of toLoad.split(",")) void loadMarriage(id).catch(() => undefined);
  }, [toLoad]);
  const [upgrading, setUpgrading] = useState(false);
  const upgrade = async () => {
    setUpgrading(true);
    const res = await becomeOrganiser();
    setUpgrading(false);
    if (res.ok) toast.success("You can now create marriages");
    else toast.error(res.errors["form"] ?? "Could not change your account.");
  };

  const shown = mine.filter(({ ms }) => (show === "all" ? true : show === "organising" ? ms.role === "organiser" : ms.role !== "organiser"));

  const createButton = (label: string) => (
    <Button asChild>
      <Link to="/marriages/new">
        <Plus /> {label}
      </Link>
    </Button>
  );

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Namaste, {user.name.split(" ")[0]}</p>
          <h1 className="heading mt-1 text-4xl sm:text-5xl">My Marriages</h1>
        </div>
        {user.canOrganise ? (
          createButton("Create new marriage")
        ) : (
          <Button variant="outline" disabled={upgrading} onClick={() => void upgrade()}>
            <Plus /> I'm organising a wedding
          </Button>
        )}
      </div>

      {mine.length > 0 ? (
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter marriages">
          {CHIPS.map((c) => (
            <Link
              key={c.id}
              to="/marriages"
              search={c.id === "all" ? {} : { show: c.id }}
              aria-current={show === c.id ? "true" : undefined}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                show === c.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
              )}
            >
              {c.label}
            </Link>
          ))}
        </div>
      ) : null}

      <div className="mt-6">
        {mine.length === 0 ? (
          user.canOrganise ? (
            <EmptyState icon={Heart} title="No marriages yet" text="Create a marriage to start inviting families and planning the seating." action={createButton("Create your first marriage")} />
          ) : (
            <EmptyState icon={Heart} title="You haven't joined any marriage" text="Open the link your family sent you." />
          )
        ) : shown.length === 0 ? (
          <EmptyState title="Nothing here" text={show === "organising" ? "You are not organising any marriage." : "You have not been invited to any marriage."} />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map(({ m, ms }) => {
              const stats = ms.role === "organiser" ? marriageStats(app, m.id) : null;
              const when = countdown(m.date);
              const body = (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <RoleBadge role={ms.role} />
                    <span className={cn("text-xs font-semibold", when === "past" ? "text-muted-foreground" : "text-primary")}>{when}</span>
                  </div>
                  <h2 className="heading mt-5 truncate text-3xl">{m.title}</h2>
                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {m.brideName} (bride) &amp; {m.groomName} (groom)
                  </p>
                  <p className="mt-4 flex items-center gap-2 text-sm">
                    <CalendarDays className="size-4 text-muted-foreground" /> {formatDate(m.date)}
                  </p>
                  <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">
                    {stats ? (app.loaded.includes(m.id) ? `${stats.joined} of ${stats.total} families joined` : "Loading families…") : `${ms.family?.name ?? ""} family`}
                  </p>
                </>
              );
              const cls = "surface block h-full p-5 transition-transform hover:-translate-y-0.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
              return (
                <li key={m.id}>
                  {ms.family ? (
                    <Link to="/marriages/$id/families/$familyId" params={{ id: m.id, familyId: ms.family.familyId }} className={cls}>
                      {body}
                    </Link>
                  ) : (
                    <Link to="/marriages/$id" params={{ id: m.id }} className={cls}>
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
