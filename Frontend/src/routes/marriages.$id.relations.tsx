import { Link, createFileRoute } from "@tanstack/react-router";
import { EyeOff, Star, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common";
import { OrganiserOnly } from "@/components/organiser-only";
import { useMarriage, useSession } from "@/components/session";
import { CellInput, CellSelect, Sheet, SheetCell, SheetRow } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { findRelation, marriageFamilies, putRelation, removeRelation, updateFamily } from "@/lib/store";
import type { Family, Relation, RelationType } from "@/lib/types";

export const Route = createFileRoute("/marriages/$id/relations")({
  head: () => ({
    meta: [
      { title: "Relations — Mandap" },
      { name: "description", content: "Private notes on which families sit in front, which to keep apart and which to seat together." },
      { property: "og:title", content: "Relations — Mandap" },
      { property: "og:description", content: "Private notes on which families sit in front, which to keep apart and which to seat together." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <OrganiserOnly>
      <Relations />
    </OrganiserOnly>
  ),
});

const TYPE_OPTIONS: Array<{ value: RelationType; label: string }> = [
  { value: "dislike", label: "Enemies — keep apart" },
  { value: "together", label: "Seat together" },
];

function errorText(errors: Record<string, string>): string {
  return errors["form"] ?? Object.values(errors)[0] ?? "Could not save.";
}

const familyOptions = (families: Family[], exclude?: string) =>
  families.map((f) => ({ value: f.familyId, label: `${f.name} family`, disabled: f.familyId === exclude }));

function Relations() {
  const { app } = useSession();
  const { marriage } = useMarriage();
  const families = marriageFamilies(app, marriage.id);
  const relations = app.relations.filter((r) => r.marriageId === marriage.id);

  if (families.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="Add families first"
        text="Relations are between families. Add the family names, then come back here."
        action={
          <Button asChild>
            <Link to="/marriages/$id/families" params={{ id: marriage.id }}>
              Go to Families
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-8">
      <p className="flex items-center gap-2 rounded-md bg-secondary px-4 py-3 text-sm font-medium text-secondary-foreground">
        <EyeOff className="size-4 shrink-0" /> Only you can see this page. Families are never told.
      </p>
      <PrioritySheet families={families} />
      <PairSheet marriageId={marriage.id} families={families} relations={relations} />
    </div>
  );
}

/** Families seated in the front rows, nearest the stage (the family's "close" flag). */
function PrioritySheet({ families }: { families: Family[] }) {
  const front = families.filter((f) => f.close);
  const others = families.filter((f) => !f.close);

  const setFront = async (familyId: string, close: boolean) => {
    const res = await updateFamily(familyId, { close });
    if (!res.ok) toast.error(errorText(res.errors));
  };

  return (
    <section aria-labelledby="priority-heading" className="grid gap-3">
      <div>
        <h2 id="priority-heading" className="heading flex items-center gap-2 text-3xl">
          <Star className="size-5" /> Front-row families
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Close relatives of the bride or groom. They get the tables nearest the stage.</p>
      </div>
      <Sheet label="Front-row families" columns={[{ label: "Family" }, { label: <span className="sr-only">Remove</span>, className: "w-16" }]}>
        {front.map((f, i) => (
          <SheetRow key={f.familyId} n={i + 1}>
            <SheetCell>
              <CellSelect
                label={`Front-row family, row ${i + 1}`}
                col="front"
                row={i}
                value={f.familyId}
                options={[{ value: f.familyId, label: `${f.name} family` }, ...others.map((o) => ({ value: o.familyId, label: `${o.name} family` }))]}
                onChange={(v) => {
                  if (v === f.familyId) return;
                  void setFront(v, true).then(() => setFront(f.familyId, false));
                }}
              />
            </SheetCell>
            <SheetCell className="px-1.5 text-right">
              <Button variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" aria-label={`Take the ${f.name} family out of the front row`} onClick={() => void setFront(f.familyId, false)}>
                <Trash2 />
              </Button>
            </SheetCell>
          </SheetRow>
        ))}
        <SheetRow n={<span aria-hidden="true">+</span>} muted>
          <SheetCell>
            <CellSelect
              label="Add a front-row family"
              col="front"
              row={front.length}
              value=""
              placeholder={others.length ? "Choose a family to seat in front…" : "Every family is already in the front row"}
              options={others.map((o) => ({ value: o.familyId, label: `${o.name} family` }))}
              disabled={others.length === 0}
              onChange={(v) => v && void setFront(v, true)}
            />
          </SheetCell>
          <SheetCell />
        </SheetRow>
      </Sheet>
    </section>
  );
}

interface Draft {
  a: string;
  type: RelationType;
  b: string;
  note: string;
}

const EMPTY: Draft = { a: "", type: "dislike", b: "", note: "" };

/** Pairs of families: enemies (never at the same table, placed far apart) or seat together. */
function PairSheet({ marriageId, families, relations }: { marriageId: string; families: Family[]; relations: Relation[] }) {
  const { app } = useSession();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);
  const name = (id: string) => families.find((f) => f.familyId === id)?.name ?? "Unknown";
  const sorted = [...relations].sort((x, y) => x.type.localeCompare(y.type) || name(x.a).localeCompare(name(y.a)));

  const saveDraft = async (d: Draft) => {
    setDraft(d);
    if (!d.a || !d.b) return;
    if (d.a === d.b) {
      toast.error("Choose two different families.");
      return;
    }
    if (findRelation(app, d.a, d.b)) toast.message(`Replaced the existing relation between ${name(d.a)} and ${name(d.b)}.`);
    setSaving(true);
    const res = await putRelation(marriageId, d);
    setSaving(false);
    if (!res.ok) {
      toast.error(errorText(res.errors));
      return;
    }
    toast.success(d.type === "dislike" ? `${name(d.a)} and ${name(d.b)} will be kept apart` : `${name(d.a)} and ${name(d.b)} will sit together`);
    setDraft(EMPTY);
  };

  /** Changing a saved row: same pair → update it; a different pair → save the new pair and drop the old one. */
  const saveRow = async (r: Relation, next: Draft) => {
    if (next.a === next.b) {
      toast.error("Choose two different families.");
      return false;
    }
    const samePair = (r.a === next.a && r.b === next.b) || (r.a === next.b && r.b === next.a);
    if (!samePair && findRelation(app, next.a, next.b)) toast.message(`Replaced the existing relation between ${name(next.a)} and ${name(next.b)}.`);
    const res = await putRelation(marriageId, next);
    if (!res.ok) {
      toast.error(errorText(res.errors));
      return false;
    }
    if (!samePair) await removeRelation(r.a, r.b);
    return true;
  };

  const remove = async (r: Relation) => {
    const res = await removeRelation(r.a, r.b);
    if (res.ok) toast.success("Relation removed");
    else toast.error(errorText(res.errors));
  };

  const columns = [
    { label: "Family A", className: "min-w-44" },
    { label: "Relation", className: "w-52" },
    { label: "Family B", className: "min-w-44" },
    { label: "Private note", className: "min-w-48" },
    { label: <span className="sr-only">Remove</span>, className: "w-16" },
  ];

  return (
    <section aria-labelledby="pairs-heading" className="grid gap-3">
      <div>
        <h2 id="pairs-heading" className="heading text-3xl">Enemies and friends</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          <strong>Enemies</strong>: never at the same table and placed far apart. <strong>Seat together</strong>: same table if possible, otherwise next to each other.
          Pick two families in the last row — it saves on its own.
        </p>
      </div>
      <Sheet label="Family relations" columns={columns}>
        {sorted.map((r, i) => {
          const cur: Draft = { a: r.a, type: r.type, b: r.b, note: r.note };
          return (
            <SheetRow key={`${r.a}-${r.b}`} n={i + 1} className={r.type === "dislike" ? "[&>td:nth-child(3)]:text-destructive" : "[&>td:nth-child(3)]:text-success"}>
              <SheetCell>
                <CellSelect label={`Family A, row ${i + 1}`} col="a" row={i} value={r.a} options={familyOptions(families, r.b)} onChange={(v) => void saveRow(r, { ...cur, a: v })} />
              </SheetCell>
              <SheetCell>
                <CellSelect label={`Relation, row ${i + 1}`} col="type" row={i} value={r.type} options={TYPE_OPTIONS} className="font-medium" onChange={(v) => void saveRow(r, { ...cur, type: v === "together" ? "together" : "dislike" })} />
              </SheetCell>
              <SheetCell>
                <CellSelect label={`Family B, row ${i + 1}`} col="b" row={i} value={r.b} options={familyOptions(families, r.a)} onChange={(v) => void saveRow(r, { ...cur, b: v })} />
              </SheetCell>
              <SheetCell>
                <CellInput label={`Private note, row ${i + 1}`} col="note" row={i} value={r.note} maxLength={200} placeholder="e.g. property dispute" onCommit={(v) => saveRow(r, { ...cur, note: v })} />
              </SheetCell>
              <SheetCell className="px-1.5 text-right">
                <Button variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" aria-label={`Remove the relation between ${name(r.a)} and ${name(r.b)}`} onClick={() => void remove(r)}>
                  <Trash2 />
                </Button>
              </SheetCell>
            </SheetRow>
          );
        })}
        <SheetRow n={<span aria-hidden="true">+</span>} muted>
          <SheetCell>
            <CellSelect label="New relation: family A" col="a" row={sorted.length} value={draft.a} placeholder="Choose family…" options={familyOptions(families, draft.b)} disabled={saving || families.length < 2} onChange={(v) => void saveDraft({ ...draft, a: v })} />
          </SheetCell>
          <SheetCell>
            <CellSelect label="New relation: type" col="type" row={sorted.length} value={draft.type} options={TYPE_OPTIONS} disabled={saving} onChange={(v) => setDraft({ ...draft, type: v === "together" ? "together" : "dislike" })} />
          </SheetCell>
          <SheetCell>
            <CellSelect label="New relation: family B" col="b" row={sorted.length} value={draft.b} placeholder="Choose family…" options={familyOptions(families, draft.a)} disabled={saving || families.length < 2} onChange={(v) => void saveDraft({ ...draft, b: v })} />
          </SheetCell>
          <SheetCell>
            <CellInput label="New relation: private note" col="note" row={sorted.length} value={draft.note} maxLength={200} placeholder="Optional note" onCommit={(v) => setDraft({ ...draft, note: v })} />
          </SheetCell>
          <SheetCell className="px-2 text-xs text-muted-foreground">{saving ? "Saving…" : ""}</SheetCell>
        </SheetRow>
      </Sheet>
      {families.length < 2 ? <p className="text-sm text-muted-foreground">Add at least two families to enter a relation.</p> : null}
    </section>
  );
}
