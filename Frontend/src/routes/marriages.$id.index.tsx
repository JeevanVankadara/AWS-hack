import { Link, Navigate, createFileRoute } from "@tanstack/react-router";
import { Accessibility, Armchair, CircleAlert, HeartHandshake, PartyPopper, Plus, TriangleAlert, UserRound, Users } from "lucide-react";
import type { ReactNode } from "react";

import { Pill, copyInvite } from "@/components/common";
import { AddFamilyDialog } from "@/components/family-dialogs";
import { useMarriage, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { TOTAL_SEATS } from "@/lib/hall";
import { changedFamilies, latestPlan, marriageFamilies, marriageStats } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/marriages/$id/")({
  head: () => ({
    meta: [
      { title: "Overview — Mandap" },
      { name: "description", content: "How many families have joined, who is coming and the state of the seating plan." },
      { property: "og:title", content: "Overview — Mandap" },
      { property: "og:description", content: "How many families have joined, who is coming and the state of the seating plan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Overview,
});

function Tile({ label, value, sub, icon, warn }: { label: string; value: ReactNode; sub?: ReactNode; icon: ReactNode; warn?: boolean }) {
  return (
    <div className={cn("surface p-4", warn && "border-destructive")}>
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <p className="eyebrow">{label}</p>
        {icon}
      </div>
      <p className="heading mt-2 text-3xl">{value}</p>
      {sub ? <p className={cn("mt-1 text-xs", warn ? "font-semibold text-destructive" : "text-muted-foreground")}>{sub}</p> : null}
    </div>
  );
}

function Overview() {
  const { app } = useSession();
  const { marriage, role, family } = useMarriage();
  const id = marriage.id;

  if (role !== "organiser") {
    if (!family) return null;
    return <Navigate to="/marriages/$id/families/$familyId" params={{ id, familyId: family.familyId }} replace />;
  }

  const stats = marriageStats(app, id);
  const plan = latestPlan(marriage);
  const changed = changedFamilies(app, marriage);
  const notJoined = marriageFamilies(app, id).filter((f) => !f.joined);
  const over = stats.seatsShort > 0;

  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile label="Families joined" value={`${stats.joined} / ${stats.total}`} icon={<Users className="size-4" />} />
        <Tile label="People coming" value={stats.coming} sub="From families who said yes" icon={<PartyPopper className="size-4" />} />
        <Tile label="Elders" value={stats.elders} icon={<UserRound className="size-4" />} />
        <Tile label="Wheelchair users" value={stats.wheelchairs} sub="Each counts as 2 seats" icon={<Accessibility className="size-4" />} />
        <Tile
          label="Seats needed"
          value={`${stats.seatsNeeded} / ${TOTAL_SEATS}`}
          sub={over ? `You need ${stats.seatsShort} more seats.` : `${TOTAL_SEATS - stats.seatsNeeded} seats free`}
          icon={over ? <TriangleAlert className="size-4 text-destructive" /> : <Armchair className="size-4" />}
          warn={over}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section className="surface p-6" aria-labelledby="seating-status">
          <p className="eyebrow">Seating status</p>
          <h2 id="seating-status" className="heading mt-2 text-3xl">
            {!plan ? "No plan yet" : plan.status === "draft" ? "Draft plan ready — review it" : `Approved plan (v${plan.version})`}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {!plan
              ? "Generate the first plan once families have joined."
              : plan.status === "draft"
                ? "Families cannot see a draft. Approve it when you are happy."
                : "Families can see their seats."}
          </p>
          {plan && changed.length > 0 ? (
            <p className="mt-4 flex items-center gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
              <CircleAlert className="size-4 shrink-0" />
              {changed.length} {changed.length === 1 ? "family" : "families"} changed since the last plan
            </p>
          ) : null}
          <Button asChild className="mt-5">
            <Link to="/marriages/$id/seating" params={{ id }}>
              <Armchair /> Open seating
            </Link>
          </Button>
        </section>

        <section className="surface p-6" aria-labelledby="quick-actions">
          <p className="eyebrow" id="quick-actions">
            Quick actions
          </p>
          <div className="mt-4 grid gap-2">
            <AddFamilyDialog
              marriage={marriage}
              trigger={
                <Button variant="outline" className="justify-start">
                  <Plus /> Add family
                </Button>
              }
            />
            <Button asChild variant="outline" className="justify-start">
              <Link to="/marriages/$id/relations" params={{ id }}>
                <HeartHandshake /> Manage relations
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-start">
              <Link to="/marriages/$id/seating" params={{ id }}>
                <Armchair /> Open seating
              </Link>
            </Button>
          </div>
        </section>
      </div>

      <section className="surface p-6" aria-labelledby="attention">
        <h2 id="attention" className="heading text-2xl">
          Families needing attention
        </h2>
        {notJoined.length === 0 && changed.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing to chase. Every family has joined and nothing changed since the last plan.</p>
        ) : (
          <ul className="mt-4 divide-y">
            {changed.map((f) => (
              <li key={`c-${f.familyId}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{f.name} family</p>
                  <Pill tone="warning">Changed since the last plan</Pill>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link to="/marriages/$id/families/$familyId" params={{ id, familyId: f.familyId }}>
                    Open
                  </Link>
                </Button>
              </li>
            ))}
            {notJoined.map((f) => (
              <li key={`n-${f.familyId}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{f.name} family</p>
                  <Pill>Not joined yet</Pill>
                </div>
                <Button variant="outline" size="sm" onClick={() => void copyInvite(f.joinCode)}>
                  Copy link
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
