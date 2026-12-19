import { Link, createFileRoute } from "@tanstack/react-router";
import { Copy, ExternalLink, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog, Pill, copyInvite, whatsappHref } from "@/components/common";
import { OrganiserOnly } from "@/components/organiser-only";
import { useMarriage, useSession } from "@/components/session";
import { CellCheck, CellInput, CellSelect, Sheet, SheetCell, SheetRow } from "@/components/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addFamily, deleteFamily, familyCounts, marriageFamilies, updateFamily } from "@/lib/store";
import type { Family, Side } from "@/lib/types";

interface FamiliesSearch {
  q?: string;
}

export const Route = createFileRoute("/marriages/$id/families/")({
  validateSearch: (search: Record<string, unknown>): FamiliesSearch => {
    const q = search["q"];
    return typeof q === "string" && q ? { q } : {};
  },
  head: () => ({
    meta: [
      { title: "Families — Mandap" },
      { name: "description", content: "Every invited family, their invite link, RSVP and head count." },
      { property: "og:title", content: "Families — Mandap" },
      { property: "og:description", content: "Every invited family, their invite link, RSVP and head count." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <OrganiserOnly>
      <Families />
    </OrganiserOnly>
  ),
});

const SIDE_OPTIONS = [
  { value: "", label: "Not set" },
  { value: "bride", label: "Bride" },
  { value: "groom", label: "Groom" },
];

const toSide = (v: string): Side => (v === "bride" || v === "groom" ? v : null);

function errorText(errors: Record<string, string>): string {
  return errors["name"] ?? errors["form"] ?? Object.values(errors)[0] ?? "Could not save.";
}

function Families() {
  const { app } = useSession();
  const { marriage } = useMarriage();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [newSide, setNewSide] = useState<Side>(null);
  const [newClose, setNewClose] = useState(false);
  const [adding, setAdding] = useState(0);
  const [removing, setRemoving] = useState<Family | null>(null);
  const id = marriage.id;

  const all = marriageFamilies(app, id);
  const q = (search.q ?? "").toLowerCase();
  const rows = q ? all.filter((f) => f.name.toLowerCase().includes(q)) : all;
  const totals = rows.reduce(
    (t, f) => {
      const c = familyCounts(app, f.familyId);
      return { people: t.people + c.people, elders: t.elders + c.elders, wheelchairs: t.wheelchairs + c.wheelchairs };
    },
    { people: 0, elders: 0, wheelchairs: 0 },
  );

  const add = async (name: string): Promise<boolean> => {
    setAdding((n) => n + 1);
    const res = await addFamily(id, { name, side: newSide, close: newClose });
    setAdding((n) => n - 1);
    if (!res.ok) {
      toast.error(errorText(res.errors));
      return false;
    }
    return true;
  };

  /** Pasting a column of names adds them all, in order. */
  const addMany = async (names: string[]) => {
    let added = 0;
    for (const n of names) if (await add(n)) added++;
    toast.success(`${added} ${added === 1 ? "family" : "families"} added`);
  };

  const save = async (f: Family, patch: { name?: string; side?: Side; close?: boolean }) => {
    const res = await updateFamily(f.familyId, patch);
    if (!res.ok) toast.error(errorText(res.errors));
    return res.ok;
  };

  const newRow = rows.length + 1;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="heading text-3xl">Families</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Type straight into the sheet. Press <kbd className="rounded border px-1 text-xs">Enter</kbd> to save a cell. Paste a column of names into the last row to add many at once.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search by family name"
            placeholder="Search families"
            className="pl-9"
            value={search.q ?? ""}
            onChange={(e) => void navigate({ to: ".", replace: true, search: e.target.value ? { q: e.target.value } : {} })}
          />
        </div>
      </div>

      <Sheet
        label="Families"
        columns={[
          { label: "Family name", className: "min-w-52" },
          { label: "Side", className: "w-28" },
          { label: "Front row", className: "w-24 text-center" },
          { label: "Status", className: "w-40" },
          { label: "People", className: "w-20 text-right" },
          { label: "Invite link", className: "w-44" },
          { label: <span className="sr-only">Actions</span>, className: "w-24" },
        ]}
        footer={
          rows.length > 0 ? (
            <tr className="border-t bg-muted/40 text-sm font-semibold">
              <td className="border-r" />
              <td className="px-2.5 py-2" colSpan={4}>
                Total · {rows.length} {rows.length === 1 ? "family" : "families"} · {all.filter((f) => f.close).length} in the front row
              </td>
              <td className="px-2.5 py-2 text-right tabular-nums">{totals.people}</td>
              <td className="px-2.5 py-2 text-xs font-normal text-muted-foreground" colSpan={2}>
                {totals.elders} elders · {totals.wheelchairs} wheelchair
              </td>
            </tr>
          ) : undefined
        }
      >
        {rows.map((f, i) => {
          const c = familyCounts(app, f.familyId);
          return (
            <SheetRow key={f.familyId} n={i + 1}>
              <SheetCell>
                <CellInput label={`Family name, row ${i + 1}`} col="name" row={i} value={f.name} maxLength={80} onCommit={(v) => (v ? save(f, { name: v }) : false)} />
              </SheetCell>
              <SheetCell>
                <CellSelect label={`Side of the ${f.name} family`} col="side" row={i} value={f.side ?? ""} options={SIDE_OPTIONS} onChange={(v) => void save(f, { side: toSide(v) })} />
              </SheetCell>
              <SheetCell>
                <CellCheck label={`Seat the ${f.name} family in the front row`} checked={f.close} onChange={(v) => void save(f, { close: v })} />
              </SheetCell>
              <SheetCell className="px-2.5">
                {f.joined ? (
                  <span className="flex flex-col">
                    <Pill tone="success" className="self-start">Joined</Pill>
                    {f.headName ? <span className="truncate text-xs text-muted-foreground">Head: {f.headName}</span> : null}
                  </span>
                ) : (
                  <Pill>Not joined</Pill>
                )}
              </SheetCell>
              <SheetCell className="px-2.5 text-right tabular-nums">{c.people}</SheetCell>
              <SheetCell className="px-1.5">
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" aria-label={`Copy invite link for the ${f.name} family`} onClick={() => void copyInvite(f.joinCode)}>
                    <Copy /> Copy
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <a href={whatsappHref(f.joinCode, f.name, marriage.title)} target="_blank" rel="noreferrer" aria-label={`Share the ${f.name} family link on WhatsApp`}>
                      WhatsApp
                    </a>
                  </Button>
                </div>
              </SheetCell>
              <SheetCell className="px-1.5">
                <div className="flex items-center justify-end gap-0.5">
                  <Button asChild variant="ghost" size="icon-sm" title="Open family">
                    <Link to="/marriages/$id/families/$familyId" params={{ id, familyId: f.familyId }} aria-label={`Open the ${f.name} family`}>
                      <ExternalLink />
                    </Link>
                  </Button>
                  <Button variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" title="Delete family" aria-label={`Delete the ${f.name} family`} onClick={() => setRemoving(f)}>
                    <Trash2 />
                  </Button>
                </div>
              </SheetCell>
            </SheetRow>
          );
        })}

        {!q ? (
          <SheetRow n={<span aria-hidden="true">+</span>} muted>
            <SheetCell>
              <CellInput
                label="New family name"
                col="name"
                row={rows.length}
                value=""
                maxLength={80}
                placeholder={adding ? "Adding…" : rows.length === 0 ? "Type the first family name, e.g. Sharma" : "Add a family…"}
                clearOnCommit
                onCommit={(v) => (v ? add(v) : false)}
                onPasteLines={(lines) => void addMany(lines)}
              />
            </SheetCell>
            <SheetCell>
              <CellSelect label="Side of the new family" col="side" row={rows.length} value={newSide ?? ""} options={SIDE_OPTIONS} onChange={(v) => setNewSide(toSide(v))} />
            </SheetCell>
            <SheetCell>
              <CellCheck label="Seat the new family in the front row" checked={newClose} onChange={setNewClose} />
            </SheetCell>
            <SheetCell className="px-2.5 text-xs text-muted-foreground" >
              <span className="sr-only">Row {newRow}: </span>New row
            </SheetCell>
            <SheetCell />
            <SheetCell />
            <SheetCell />
          </SheetRow>
        ) : null}
        {q && rows.length === 0 ? (
          <tr>
            <td colSpan={8} className="px-4 py-6 text-center text-sm text-muted-foreground">
              No family matches “{search.q}”.
            </td>
          </tr>
        ) : null}
      </Sheet>

      <p className="text-xs text-muted-foreground">
        <strong>Front row</strong>: close relatives of the bride or groom, seated at the tables nearest the stage. Only you see this.
      </p>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Delete the ${removing?.name ?? ""} family?`}
        description="This removes the family, its members, its relations and its invite link. Anyone who joined through the link loses access. This cannot be undone."
        confirmLabel="Delete family"
        destructive
        onConfirm={async () => {
          if (!removing) return;
          const res = await deleteFamily(removing.familyId);
          if (res.ok) toast.success("Family deleted");
          else toast.error(errorText(res.errors));
          setRemoving(null);
        }}
      />
    </div>
  );
}
