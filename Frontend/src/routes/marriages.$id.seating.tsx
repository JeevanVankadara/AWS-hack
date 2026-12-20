import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, CircleCheck, Download, GitCompareArrows, Loader2, Lock, PanelBottomOpen, Printer, RefreshCw, Smile, Sparkles, TriangleAlert, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog, Pill } from "@/components/common";
import { FamilySearch } from "@/components/family-search";
import { FloorLegend, FloorPlan, type Occupant } from "@/components/floor-plan";
import { OrganiserOnly } from "@/components/organiser-only";
import { useMarriage, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { downloadBlob, toCsv } from "@/lib/download";
import { famColor } from "@/lib/format";
import { planHappiness } from "@/lib/happiness";
import { HALL, WARMTH_LABELS, doorLabel, getTable, seatCode } from "@/lib/hall";
import { planOccupants } from "@/lib/occupants";
import { approvePlan, approvedPlan, changedFamilies, generatePlan, latestPlan, marriageFamilies, marriageStats, setSeatingLocked, undoDraft, waitForPlan } from "@/lib/store";
import type { Family, Plan } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/marriages/$id/seating")({
  head: () => ({
    meta: [
      { title: "Seating — Mandap" },
      { name: "description", content: "The hall floor plan: generate, review and approve the seating plan." },
      { property: "og:title", content: "Seating — Mandap" },
      { property: "og:description", content: "The hall floor plan: generate, review and approve the seating plan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <OrganiserOnly>
      <Seating />
    </OrganiserOnly>
  ),
});

type PanelTab = "table" | "family" | "why" | "problems";

function Seating() {
  const { app } = useSession();
  const { marriage } = useMarriage();
  const id = marriage.id;
  const isMobile = useIsMobile();

  const [tab, setTab] = useState<PanelTab>("table");
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [familyId, setFamilyId] = useState<string | null>(null);
  const [showWarmth, setShowWarmth] = useState(false);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmFresh, setConfirmFresh] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const plan = latestPlan(marriage);
  const approved = approvedPlan(marriage);
  const isDraft = plan?.status === "draft";
  const families = marriageFamilies(app, id);
  const stats = marriageStats(app, id);
  const changed = changedFamilies(app, marriage);
  const occupants = useMemo(() => planOccupants(app, id, plan), [app, id, plan]);
  const happiness = useMemo(
    () => (plan ? planHappiness(plan, marriageFamilies(app, id), app.people, app.relations.filter((rel) => rel.marriageId === id)) : null),
    [app, id, plan],
  );
  const canCompare = Boolean(isDraft && approved && plan && plan.movedIds.length > 0);
  const comparing = compare && canCompare;
  const problemTables = useMemo(() => new Set((plan?.problems ?? []).map((p) => p.table).filter((t): t is string => t !== null)), [plan]);
  const runId = marriage.planRun?.status === "running" ? marriage.planRun.runId : null;
  const generating = runId !== null;
  const blockedReason = stats.joined === 0 ? "No family has joined yet." : stats.coming === 0 ? "No family has said it is coming yet." : null;

  // Also picks up a run started before this page was opened or reloaded.
  useEffect(() => {
    if (!runId) return;
    const stop = new AbortController();
    waitForPlan(id, stop.signal)
      .then((done) => {
        if (!done) return;
        setSelectedTable(null);
        if (done.status === "done") toast.success(`Draft v${done.version} ready`);
        else toast.error("The plan could not be generated. Try again.");
      })
      .catch(() => toast.error("Could not check on the plan. Reload the page to see it."));
    return () => stop.abort();
  }, [id, runId]);

  /** Does one plan action at a time and reports how it went. */
  const act = async (action: () => ReturnType<typeof generatePlan>, success?: string) => {
    if (busy || generating) return;
    setBusy(true);
    const res = await action();
    setBusy(false);
    if (!res.ok) toast.error(Object.values(res.errors)[0] ?? "Something went wrong.");
    else if (success) toast.success(success);
  };
  const run = (mode: "adjust" | "fresh") => void act(() => generatePlan(id, mode));

  const selectTable = (tid: string) => {
    setSelectedTable(tid);
    setTab("table");
    if (isMobile) setSheetOpen(true);
  };

  const exportList = () => {
    const rows = [["Table", "Seat", "Name", "Family", "Elder", "Wheelchair"]];
    for (const o of occupants) rows.push([o.table, seatCode(o.table, o.seat), o.name, o.familyName, o.elder ? "Yes" : "", o.wheelchair ? "Yes" : ""]);
    downloadBlob(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }), `seating-${marriage.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`);
  };

  const panel = (
    <Panel
      tab={tab}
      onTab={setTab}
      plan={plan}
      occupants={occupants}
      families={families}
      selectedTable={selectedTable}
      familyId={familyId}
      onFamily={setFamilyId}
      onJump={(tid) => {
        setSelectedTable(tid);
        setTab("table");
      }}
    />
  );

  return (
    <div className="grid gap-4">
      <h2 className="heading hidden text-2xl print:block">{marriage.title} — floor plan</h2>

      {/* action bar */}
      <div className="surface flex flex-wrap items-center gap-3 p-3 sm:p-4" data-print-hide>
        <div className="mr-auto flex flex-wrap items-center gap-2">
          <Pill tone={!plan ? "muted" : isDraft ? "warning" : "success"} className="px-3 py-1 text-sm">
            {!plan ? "No plan" : isDraft ? `Draft v${plan.version}` : `Approved v${plan.version}`}
          </Pill>
          {plan ? (
            <span className="text-sm text-muted-foreground">
              Confidence <span className="font-semibold text-foreground tabular-nums">{plan.confidence}%</span>
            </span>
          ) : null}
          {plan?.check ? (
            <span
              className="flex items-center gap-1 text-sm text-muted-foreground"
              title={
                plan.check.violations.length === 0
                  ? "The rule checker found no broken rule"
                  : plan.check.violations.slice(0, 8).map((v) => `${v.kind === "hard" ? "Must" : "Wish"}: ${v.message}`).join("\n")
              }
            >
              {plan.check.valid ? <CircleCheck className="size-4" /> : <TriangleAlert className="size-4 text-destructive" />} Rule check{" "}
              <span className="font-semibold text-foreground tabular-nums">{plan.check.score}/100</span>
              {plan.check.valid ? null : <span className="text-destructive">({plan.check.summary.hardViolations} must-rules broken)</span>}
            </span>
          ) : null}
          {happiness ? (
            <span className="flex items-center gap-1 text-sm text-muted-foreground" title="How many of the families' wishes this plan meets, averaged over everyone coming">
              <Smile className="size-4" /> Happiness <span className="font-semibold text-foreground tabular-nums">{happiness.score}/100</span>
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2" title="While locked, family heads cannot add or remove people, change RSVP or elder/wheelchair needs. You still can.">
          <Switch
            id="seating-lock"
            checked={marriage.seatingLocked}
            disabled={busy || generating}
            onCheckedChange={(v) => void act(() => setSeatingLocked(id, v), v ? "Seating locked: families can no longer change who is coming" : "Seating unlocked: families can edit again")}
          />
          <Label htmlFor="seating-lock" className="flex items-center gap-1.5 font-normal">
            <Lock className="size-4" /> Lock seating
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="compare" checked={comparing} disabled={!canCompare} onCheckedChange={setCompare} />
          <Label htmlFor="compare" className={cn("flex items-center gap-1.5 font-normal", !canCompare && "text-muted-foreground")}>
            <GitCompareArrows className="size-4" /> Compare
          </Label>
        </div>
        {plan ? (
          <div className="flex">
            <Button className="rounded-r-none" disabled={busy || generating || blockedReason !== null} onClick={() => run("adjust")}>
              <RefreshCw /> Regenerate
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="rounded-l-none border-l border-primary-foreground/30 px-2" aria-label="Regenerate options" disabled={busy || generating || blockedReason !== null}>
                  <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuItem onSelect={() => run("adjust")} className="grid gap-0.5">
                  <span className="font-medium">Adjust</span>
                  <span className="text-xs text-muted-foreground">Moves as few people as possible.</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setConfirmFresh(true)} className="grid gap-0.5">
                  <span className="font-medium">Fresh plan</span>
                  <span className="text-xs text-muted-foreground">Starts again. May move many people.</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" disabled={!plan}>
              <Download /> Export
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={exportList}>
              <Download /> Download seating list
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => window.setTimeout(() => window.print(), 100)}>
              <Printer /> Print floor plan
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {stats.seatsShort > 0 ? (
        <p role="alert" className="flex items-center gap-2 rounded-md bg-danger-soft px-4 py-3 text-sm font-medium" data-print-hide>
          <TriangleAlert className="size-4 shrink-0 text-destructive" /> You need {stats.seatsShort} more seats.
        </p>
      ) : null}

      {isDraft && plan && !generating ? (
        <div role="status" className="surface flex flex-wrap items-center gap-3 border-primary p-4" data-print-hide>
          <p className="mr-auto">
            <span className="heading text-xl">
              {approved ? `${plan.movedIds.length} ${plan.movedIds.length === 1 ? "person" : "people"} moved` : `${Object.keys(plan.seats).length} people seated`}
            </span>
            <span className="block text-sm text-muted-foreground">This is a draft. Families only see a plan after you approve it.</span>
          </p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setCompare(false);
              void act(() => undoDraft(id, plan), approved ? "Back to the approved plan" : "Draft removed");
            }}
          >
            <Undo2 /> Undo
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setCompare(false);
              void act(() => approvePlan(id, plan), `Plan v${plan.version} approved`);
            }}
          >
            <CircleCheck /> Approve
          </Button>
        </div>
      ) : null}

      {plan && changed.length > 0 && !isDraft ? (
        <p className="flex items-center gap-2 rounded-md bg-warning-soft px-4 py-3 text-sm text-warning" data-print-hide>
          <TriangleAlert className="size-4 shrink-0" />
          {changed.length} {changed.length === 1 ? "family" : "families"} changed since the last plan ({changed.map((f) => f.name).join(", ")}). Regenerate to include the changes.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="surface min-w-0 p-3" aria-label="Floor plan">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-1 pb-3" data-print-hide>
            <div className="flex items-center gap-2">
              <Switch id="warmth" checked={showWarmth} onCheckedChange={setShowWarmth} />
              <Label htmlFor="warmth" className="font-normal">Show warmth</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="problems-only" checked={problemsOnly} disabled={!plan} onCheckedChange={setProblemsOnly} />
              <Label htmlFor="problems-only" className="font-normal">Show rule problems only</Label>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="highlight-family" className="font-normal">Highlight</Label>
              <FamilySearch id="highlight-family" families={families} value={familyId} onChange={setFamilyId} happiness={happiness?.families} />
              {familyId && happiness?.families.has(familyId) ? (
                <span className="text-sm text-muted-foreground">
                  Happiness <span className="font-semibold text-foreground tabular-nums">{happiness.families.get(familyId)}/100</span>
                </span>
              ) : null}
            </div>
            <Button variant="outline" size="sm" className="ml-auto lg:hidden" onClick={() => setSheetOpen(true)}>
              <PanelBottomOpen /> Details
            </Button>
          </div>

          <div className="relative">
            <FloorPlan
              occupants={occupants}
              selectedTable={selectedTable}
              onSelectTable={selectTable}
              showWarmth={showWarmth}
              highlightFamily={familyId}
              focusTables={problemsOnly && plan ? problemTables : null}
              compare={comparing}
              interactive={!generating}
              className="aspect-[5/4] max-h-[80vh] w-full rounded-md border bg-floor"
            />
            {!plan && !generating ? (
              <div className="absolute inset-0 grid place-items-center p-4" data-print-hide>
                <div className="surface shadow-pop max-w-sm p-6 text-center">
                  <h2 className="heading text-2xl">The hall is empty</h2>
                  <p className="mt-2 text-sm text-muted-foreground">40 tables, 400 seats. One click seats every family that is coming.</p>
                  <Button size="lg" className="mt-4" disabled={busy || blockedReason !== null} onClick={() => run("fresh")}>
                    <Sparkles /> Generate the first plan
                  </Button>
                  {blockedReason ? <p className="mt-2 text-xs font-medium text-warning">{blockedReason}</p> : null}
                </div>
              </div>
            ) : null}
            {generating ? (
              <div className="absolute inset-0 grid place-items-center bg-background/70 backdrop-blur-sm" role="status" aria-live="polite">
                <div className="surface shadow-pop grid w-72 gap-1 p-5">
                  <p className="flex items-center gap-2 font-medium">
                    <Loader2 className="size-4 animate-spin text-primary" /> Building the plan…
                  </p>
                  <p className="text-sm text-muted-foreground">A full hall can take about a minute. You can leave this page; the plan will be here when you come back.</p>
                </div>
              </div>
            ) : null}
          </div>
          <div className="px-1 pt-3">
            <FloorLegend showWarmth={showWarmth} />
          </div>
        </section>

        <aside className="surface hidden self-start p-4 lg:block" aria-label="Details" data-print-hide>
          {panel}
        </aside>
      </div>

      <Sheet open={sheetOpen && isMobile} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="heading text-xl">Details</SheetTitle>
            <SheetDescription className="sr-only">Table, family, reasons and problems for the seating plan.</SheetDescription>
          </SheetHeader>
          <div className="mt-3">{panel}</div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmFresh}
        onOpenChange={setConfirmFresh}
        title="Start a fresh plan?"
        description="This may move many people. Continue?"
        confirmLabel="Continue"
        onConfirm={() => {
          setConfirmFresh(false);
          run("fresh");
        }}
      />
    </div>
  );
}

function PersonRow({ o }: { o: Occupant }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2">
      <span className="flex min-w-0 items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: famColor(o.colorIndex) }} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{o.name}</span>
          <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {o.familyName} family
            {o.elder ? <Pill tone="warning" className="px-1.5 py-0">Elder</Pill> : null}
            {o.wheelchair ? <Pill tone="primary" className="px-1.5 py-0">Wheelchair</Pill> : null}
          </span>
        </span>
      </span>
      <span className="text-xs font-semibold tabular-nums">{seatCode(o.table, o.seat)}</span>
    </li>
  );
}

function FamilySelect({ families, value, onChange, label }: { families: Family[]; value: string | null; onChange: (id: string | null) => void; label: string }) {
  return (
    <Select value={value ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Pick a family</SelectItem>
        {families.map((f) => (
          <SelectItem key={f.familyId} value={f.familyId}>
            {f.name} family
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Panel({
  tab,
  onTab,
  plan,
  occupants,
  families,
  selectedTable,
  familyId,
  onFamily,
  onJump,
}: {
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  plan: Plan | null;
  occupants: Occupant[];
  families: Family[];
  selectedTable: string | null;
  familyId: string | null;
  onFamily: (id: string | null) => void;
  onJump: (table: string) => void;
}) {
  const table = selectedTable ? getTable(selectedTable) : undefined;
  const atTable = occupants.filter((o) => o.table === selectedTable);
  const used = atTable.reduce((n, o) => n + (o.wheelchair ? 2 : 1), 0);
  const family = families.find((f) => f.familyId === familyId);
  const familySeats = occupants.filter((o) => o.familyId === familyId);
  const familyTables = [...new Set(familySeats.map((o) => o.table))];
  const hint = (text: string) => <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;

  return (
    <Tabs value={tab} onValueChange={(v) => onTab(v as PanelTab)}>
      <TabsList className="grid h-auto w-full grid-cols-4">
        <TabsTrigger value="table">Table</TabsTrigger>
        <TabsTrigger value="family">Family</TabsTrigger>
        <TabsTrigger value="why">Why?</TabsTrigger>
        <TabsTrigger value="problems">
          Problems{plan && plan.problems.length > 0 ? <span className="ml-1 tabular-nums">({plan.problems.length})</span> : null}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="table">
        {!table ? (
          hint("Click a table on the plan to see who sits there.")
        ) : (
          <div>
            <h3 className="heading mt-2 text-3xl">Table {table.id}</h3>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-md bg-muted px-3 py-2"><dt className="text-xs text-muted-foreground">Row</dt><dd className="font-semibold">{table.row} · {table.shape === "round" ? "Round" : "Rectangle"}</dd></div>
              <div className="rounded-md bg-muted px-3 py-2"><dt className="text-xs text-muted-foreground">Warmth</dt><dd className="font-semibold">{table.warmth} of 4 · {WARMTH_LABELS[table.warmth]}</dd></div>
              <div className="rounded-md bg-muted px-3 py-2"><dt className="text-xs text-muted-foreground">Nearest door</dt><dd className="font-semibold">{table.doorDistance} m · {doorLabel(table.doorId)}</dd></div>
              <div className="rounded-md bg-muted px-3 py-2"><dt className="text-xs text-muted-foreground">Free seats</dt><dd className="font-semibold tabular-nums">{HALL.seatsPerTable - used} of {HALL.seatsPerTable}</dd></div>
            </dl>
            {atTable.length === 0 ? hint("Nobody is seated here.") : <ul className="mt-3 divide-y">{atTable.map((o) => <PersonRow key={o.personId} o={o} />)}</ul>}
          </div>
        )}
      </TabsContent>

      <TabsContent value="family">
        <div className="mt-2 grid gap-3">
          <FamilySelect families={families} value={familyId} onChange={onFamily} label="Family to show" />
          {!family ? (
            hint("Pick a family to highlight its tables on the plan.")
          ) : familySeats.length === 0 ? (
            hint(plan ? "This family has no seats in this plan." : "There is no plan yet.")
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {familyTables.map((t) => (
                  <Button key={t} size="xs" variant="outline" onClick={() => onJump(t)}>
                    {t}
                  </Button>
                ))}
              </div>
              <ul className="divide-y">{familySeats.map((o) => <PersonRow key={o.personId} o={o} />)}</ul>
            </>
          )}
        </div>
      </TabsContent>

      <TabsContent value="why">
        <div className="mt-2 grid gap-3">
          <p className="text-sm font-medium">Why this table?</p>
          <FamilySelect families={families} value={familyId} onChange={onFamily} label="Family to explain" />
          {!family ? (
            hint("Pick a family to read why it was seated where it is.")
          ) : !plan || !plan.reasons[family.familyId] ? (
            hint(plan ? "This family has no seats in this plan." : "There is no plan yet.")
          ) : (
            <ul className="grid gap-2">
              {(plan.reasons[family.familyId] ?? []).map((r) => (
                <li key={r} className="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-sm">
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" /> {r}
                </li>
              ))}
            </ul>
          )}
        </div>
      </TabsContent>

      <TabsContent value="problems">
        {!plan ? (
          hint("There is no plan yet.")
        ) : plan.problems.length === 0 ? (
          hint("Every rule is met in this plan.")
        ) : (
          <ul className="mt-2 grid gap-2">
            {plan.problems.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={!p.table}
                  onClick={() => p.table && onJump(p.table)}
                  className="flex w-full cursor-pointer items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-left text-sm transition-opacity hover:opacity-85 disabled:cursor-default"
                >
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                  <span>
                    {p.text}
                    {p.table ? <span className="block text-xs font-semibold text-warning">Go to {p.table}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </TabsContent>
    </Tabs>
  );
}
