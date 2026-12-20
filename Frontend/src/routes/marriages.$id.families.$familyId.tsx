import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Info, Lock, Pencil, Plus, Trash2, UserRoundCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog, EmptyState, ErrorState, InviteActions, Pill, SideLabel } from "@/components/common";
import { PersonDialog } from "@/components/family-dialogs";
import { ELDER_DISCLAIMER, FamilyWizard } from "@/components/family-wizard";
import { useMarriage, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { inviteUrl } from "@/lib/format";
import { seatCode } from "@/lib/hall";
import { approvedPlan, familyDetailsSaved, familyPeople, headName, latestPlan, removePerson, updateFamily } from "@/lib/store";
import type { Person } from "@/lib/types";

export const Route = createFileRoute("/marriages/$id/families/$familyId")({
  head: () => ({
    meta: [
      { title: "Family — Mandap" },
      { name: "description", content: "A family's RSVP and the people who are coming to the wedding." },
      { property: "og:title", content: "Family — Mandap" },
      { property: "og:description", content: "A family's RSVP and the people who are coming to the wedding." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FamilyPage,
});

function FamilyPage() {
  const { familyId } = Route.useParams();
  const { app } = useSession();
  const { marriage, role, family: ownFamily } = useMarriage();
  const [dialog, setDialog] = useState<{ person: Person | null } | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const id = marriage.id;

  const family = app.families.find((f) => f.familyId === familyId && f.marriageId === id);
  if (!family) return <ErrorState message="This family does not exist in this marriage." />;
  if (role !== "organiser" && ownFamily?.familyId !== family.familyId) {
    return <ErrorState message="You can only see your own family." />;
  }

  const people = familyPeople(app, family.familyId);
  const head = people.find((p) => p.personId === family.headPersonId) ?? null;
  const canEdit = role === "organiser" || role === "head";
  // While the organiser has locked the seating, a head may only fix names.
  const headcountLocked = marriage.seatingLocked && role !== "organiser";
  const canChangeHeadcount = canEdit && !headcountLocked;
  const plan = role === "organiser" ? latestPlan(marriage) : approvedPlan(marriage);
  const relations = app.relations.filter((r) => r.a === family.familyId || r.b === family.familyId);

  if (role === "head" && !headcountLocked && !familyDetailsSaved(app, family)) {
    return <FamilyWizard family={family} people={people} headPersonId={head?.personId ?? null} />;
  }

  const sorted = [...people].sort((a, b) => Number(b.personId === head?.personId) - Number(a.personId === head?.personId));

  return (
    <div className="grid gap-5">
      {role === "organiser" ? (
        <Button asChild variant="ghost" size="sm" className="-ml-2 justify-self-start">
          <Link to="/marriages/$id/families" params={{ id }}>
            <ArrowLeft /> All families
          </Link>
        </Button>
      ) : null}

      <section className="surface p-5 sm:p-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <p className="eyebrow"><SideLabel side={family.side} /></p>
            <h2 className="heading mt-1 truncate text-4xl">{family.name} family</h2>
            <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              <UserRoundCheck className="size-4" /> {headName(app, family) ? `Head: ${headName(app, family)}` : "Not joined yet"}
            </p>
          </div>
          {family.rsvp === "yes" ? <Pill tone="success">Coming</Pill> : family.rsvp === "no" ? <Pill tone="danger">Not coming</Pill> : <Pill>No answer yet</Pill>}
        </div>

        {canChangeHeadcount && family.joined ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4 text-sm">
            <span className="mr-1 text-muted-foreground">Will the family attend?</span>
            <Button size="sm" variant={family.rsvp === "yes" ? "default" : "outline"} aria-pressed={family.rsvp === "yes"} onClick={() => void updateFamily(family.familyId, { rsvp: "yes" }).then((r) => (r.ok ? toast.success("RSVP saved") : toast.error(r.errors["form"] ?? "Could not save")))}>
              Yes
            </Button>
            <Button size="sm" variant={family.rsvp === "no" ? "default" : "outline"} aria-pressed={family.rsvp === "no"} onClick={() => void updateFamily(family.familyId, { rsvp: "no" }).then((r) => (r.ok ? toast.success("RSVP saved") : toast.error(r.errors["form"] ?? "Could not save")))}>
              No
            </Button>
          </div>
        ) : null}

        {role === "organiser" ? (
          <div className="mt-4 grid gap-2 border-t pt-4">
            <label htmlFor="invite-link" className="text-sm font-medium">
              Invite link
            </label>
            <Input id="invite-link" readOnly value={inviteUrl(family.joinCode)} onFocus={(e) => e.target.select()} />
            <InviteActions code={family.joinCode} familyName={family.name} marriageTitle={marriage.title} compact />
          </div>
        ) : null}
      </section>

      {role === "head" && headcountLocked ? (
        <p className="flex items-start gap-2 rounded-md bg-secondary px-4 py-3 text-sm text-secondary-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" />
          The organiser has locked the seating, so people can no longer be added or removed. You can still correct a name. For any other change, contact the organiser.
        </p>
      ) : role === "head" ? (
        <p className="flex items-start gap-2 rounded-md bg-secondary px-4 py-3 text-sm text-secondary-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          {family.rsvp === "no"
            ? "Thank you for letting us know. If your plans change, choose Yes above and add your family members."
            : "You can change these details any time before the wedding. The organiser will see that your family changed."}
        </p>
      ) : null}
      {role === "member" ? (
        <p className="flex items-start gap-2 rounded-md bg-secondary px-4 py-3 text-sm text-secondary-foreground">
          <Info className="mt-0.5 size-4 shrink-0" /> Your family head manages these details. Only your family head can change these details.
        </p>
      ) : null}

      {role === "organiser" ? (
        <section className="surface p-5 sm:p-6" aria-labelledby="private-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="private-heading" className="heading text-2xl">
              Only you can see this
            </h3>
            <Pill tone="primary">Organiser only</Pill>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-md border px-4 py-3">
            <label htmlFor="close-family" className="text-sm">
              <span className="font-medium">Close family</span>
              <span className="block text-muted-foreground">Close relatives are seated nearer the stage</span>
            </label>
            <Switch id="close-family" checked={family.close} onCheckedChange={(v) => void updateFamily(family.familyId, { close: v })} />
          </div>
          <div className="mt-4">
            <p className="text-sm font-medium">Relations involving this family</p>
            {relations.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">No relations yet.</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {relations.map((r) => {
                  const other = app.families.find((f) => f.familyId === (r.a === family.familyId ? r.b : r.a));
                  return (
                    <li key={`${r.a}-${r.b}`} className="flex flex-wrap items-center gap-2 text-sm">
                      <Pill tone={r.type === "dislike" ? "danger" : "success"}>{r.type === "dislike" ? "Keep apart" : "Seat together"}</Pill>
                      <span className="font-medium">{other?.name} family</span>
                      {r.note ? <span className="text-muted-foreground">— {r.note}</span> : null}
                    </li>
                  );
                })}
              </ul>
            )}
            <Button asChild variant="link" size="sm" className="mt-2 px-0">
              <Link to="/marriages/$id/relations" params={{ id }}>
                Manage relations
              </Link>
            </Button>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="members-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id="members-heading" className="heading text-2xl">
            Members <span className="text-muted-foreground">({people.length})</span>
          </h3>
          {canChangeHeadcount && family.joined ? (
            <Button onClick={() => setDialog({ person: null })}>
              <Plus /> Add member
            </Button>
          ) : null}
        </div>
        {canEdit ? <p className="mb-3 text-xs text-muted-foreground">{ELDER_DISCLAIMER}</p> : null}

        {people.length === 0 ? (
          <EmptyState
            title={family.joined ? "No members yet" : "Not joined yet"}
            text={family.joined ? "Add the people who are coming." : "Members will appear here once someone from the family opens the invite link."}
          />
        ) : (
          <ul className="surface divide-y">
            {sorted.map((p) => {
              const isHead = p.personId === head?.personId;
              const ref = plan?.seats[p.personId];
              return (
                <li key={p.personId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {isHead ? <Pill tone="highlight">Head</Pill> : null}
                      {p.elder ? <Pill tone="warning">Elder</Pill> : null}
                      {p.wheelchair ? <Pill tone="primary">Wheelchair</Pill> : null}
                      {p.hasAccount ? <Pill tone="success">Has account</Pill> : null}
                      {ref ? <span className="text-xs tabular-nums text-muted-foreground">{seatCode(ref.table, ref.seat)}</span> : null}
                    </div>
                  </div>
                  {canEdit ? (
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setDialog({ person: p })} aria-label={`Edit ${p.name}`}>
                        <Pencil /> <span className="hidden sm:inline">Edit</span>
                      </Button>
                      {isHead || headcountLocked ? null : (
                        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setRemoving(p)} aria-label={`Remove ${p.name}`}>
                          <Trash2 /> <span className="hidden sm:inline">Remove</span>
                        </Button>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {dialog ? (
        <PersonDialog key={dialog.person?.personId ?? "new"} familyId={family.familyId} person={dialog.person} needsLocked={headcountLocked} open onOpenChange={(o) => !o && setDialog(null)} />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove this member?"
        description={`${removing?.name ?? "This person"} will be removed from the ${family.name} family and from the seating.`}
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          if (!removing) return;
          const res = await removePerson(removing.personId);
          if (res.ok) toast.success("Member removed");
          else toast.error(res.errors["form"] ?? "Could not remove this member.");
          setRemoving(null);
        }}
      />
    </div>
  );
}
