import { Link, createFileRoute } from "@tanstack/react-router";
import { Armchair, DoorOpen } from "lucide-react";

import { EmptyState, Pill } from "@/components/common";
import { FloorPlan } from "@/components/floor-plan";
import { useMarriage, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { doorLabel, getTable, seatCode } from "@/lib/hall";
import { approvedPlan, familyPeople } from "@/lib/store";

export const Route = createFileRoute("/marriages/$id/my-seat")({
  head: () => ({
    meta: [
      { title: "My seat — Mandap" },
      { name: "description", content: "Your table and seat at the wedding, and which door to enter by." },
      { property: "og:title", content: "My seat — Mandap" },
      { property: "og:description", content: "Your table and seat at the wedding, and which door to enter by." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MySeat,
});

function MySeat() {
  const { app, user } = useSession();
  const { marriage, role, family } = useMarriage();
  const plan = approvedPlan(marriage);

  if (role === "organiser" || !family) {
    return (
      <EmptyState
        icon={Armchair}
        title="This page is for families"
        text="As the organiser you see every seat on the Seating page."
        action={
          <Button asChild>
            <Link to="/marriages/$id/seating" params={{ id: marriage.id }}>
              Open seating
            </Link>
          </Button>
        }
      />
    );
  }

  if (!plan) {
    return <EmptyState icon={Armchair} title="Not ready yet" text="Seating will appear here once the organiser finalises it." />;
  }

  const people = familyPeople(app, family.familyId);
  const me = people.find((p) => p.hasAccount && p.name === user.name);
  const mine = me ? plan.seats[me.personId] : undefined;
  const table = mine ? getTable(mine.table) : undefined;
  const familyTables = [...new Set(people.map((p) => plan.seats[p.personId]?.table).filter((t): t is string => Boolean(t)))];

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-5">
      {mine && table ? (
        <section className="surface shadow-pop p-6 text-center sm:p-8" aria-label="Your seat">
          <p className="eyebrow">Your seat</p>
          <p className="heading mt-3 text-5xl sm:text-6xl">
            Table {table.id} <span className="text-muted-foreground">·</span> Seat {mine.seat}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Row {table.row} · {seatCode(table.id, mine.seat)}
          </p>
          <p className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-2 font-medium text-secondary-foreground">
            <DoorOpen className="size-4" /> Enter by the {doorLabel(table.doorId)}
          </p>
        </section>
      ) : (
        <EmptyState
          icon={Armchair}
          title="You do not have a seat yet"
          text={family.rsvp === "no" ? "Your family told the organiser it is not coming." : "Ask your family head to add you to the family's list. Your family's tables are shown below."}
        />
      )}

      {familyTables.length > 0 ? (
        <section className="surface p-3 sm:p-4" aria-label="Where to find your table">
          <FloorPlan occupants={[]} simple={{ primary: table?.id ?? null, others: familyTables.filter((t) => t !== table?.id) }} interactive={false} className="aspect-[5/4] w-full" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 pb-1 pt-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full bg-primary" /> Your table</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full bg-highlight" /> Other tables of your family</span>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="family-seats">
        <h2 id="family-seats" className="heading text-2xl">
          {family.name} family
        </h2>
        <ul className="surface mt-3 divide-y">
          {people.map((p) => {
            const ref = plan.seats[p.personId];
            return (
              <li key={p.personId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{p.name}</span>
                  {p.personId === me?.personId ? <Pill tone="highlight">You</Pill> : null}
                </span>
                <span className="text-sm font-semibold tabular-nums">{ref ? seatCode(ref.table, ref.seat) : <span className="font-normal text-muted-foreground">No seat yet</span>}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
