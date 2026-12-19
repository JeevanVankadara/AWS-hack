import { ArrowLeft, ArrowRight, Check, Info, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Pill } from "@/components/common";
import { YesNo } from "@/components/family-dialogs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveFamilyDetails, type WizardMember } from "@/lib/store";
import type { Family, FieldErrors, Person } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = ["Coming?", "How many?", "Members", "Review"];
const MAX_PEOPLE = 40;

export const ELDER_DISCLAIMER =
  "We ask about elders only to keep them away from cold window tables and seat them with family. Wheelchair users are seated near the doors with extra space.";

/** The family head's step-by-step form, opened right after joining. */
export function FamilyWizard({ family, people, headPersonId }: { family: Family; people: Person[]; headPersonId: string | null }) {
  const [step, setStep] = useState(0);
  const [members, setMembers] = useState<WizardMember[]>(() => {
    const head = people.find((p) => p.personId === headPersonId);
    const rest = people.filter((p) => p.personId !== headPersonId);
    return [...(head ? [head] : []), ...rest].map((p) => ({ personId: p.personId, name: p.name, elder: p.elder, wheelchair: p.wheelchair }));
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [removing, setRemoving] = useState(false);

  const add = () => {
    if (members.length >= MAX_PEOPLE) return;
    setMembers((m) => [...m, { personId: null, name: "", elder: false, wheelchair: false }]);
  };
  const patch = (i: number, p: Partial<WizardMember>) => setMembers((m) => m.map((x, k) => (k === i ? { ...x, ...p } : x)));

  const [busy, setBusy] = useState(false);
  const decline = async () => {
    setBusy(true);
    const res = await saveFamilyDetails(family.familyId, { rsvp: "no", members: [] });
    setBusy(false);
    if (res.ok) toast.success("Thank you for letting us know");
    else toast.error(res.errors["form"] ?? "Could not save. Try again.");
  };

  const validate = (): boolean => {
    const e: FieldErrors = {};
    members.forEach((m, i) => {
      if (!m.name.trim()) e[`member-${i}`] = "Enter this person's name.";
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    setBusy(true);
    const res = await saveFamilyDetails(family.familyId, { rsvp: "yes", members });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.errors);
      if (res.errors["form"]) toast.error(res.errors["form"]);
      setStep(2);
      return;
    }
    toast.success("Family details saved");
  };

  const title = (i: number) => (members[i]?.name.trim() ? members[i]?.name.trim() : `Member ${i + 1}`);

  return (
    <section className="surface mx-auto w-full max-w-2xl p-5 sm:p-8" aria-label="Family details form">
      <ol className="flex items-center gap-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 flex-col gap-1.5" aria-current={i === step ? "step" : undefined}>
            <span className={cn("h-1.5 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />
            <span className={cn("text-xs", i === step ? "font-semibold text-foreground" : "text-muted-foreground")}>
              {i + 1}. {s}
            </span>
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <div className="mt-8">
          <h2 className="heading text-3xl">Will your family attend?</h2>
          <p className="mt-2 text-sm text-muted-foreground">You are answering for the whole {family.name} family.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <Button size="lg" className="h-14 text-base" onClick={() => setStep(1)}>
              Yes, we are coming
            </Button>
            <Button size="lg" variant="outline" className="h-14 text-base" disabled={busy} onClick={() => void decline()}>
              No, we cannot come
            </Button>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="mt-8">
          <h2 className="heading text-3xl">How many people in your family are coming (including you)?</h2>
          <div className="mt-6 flex items-center justify-center gap-5">
            <Button size="icon-lg" variant="outline" className="size-14 rounded-full" aria-label="One person fewer" disabled={members.length <= 1} onClick={() => setRemoving(true)}>
              <Minus />
            </Button>
            <output className="heading w-20 text-center text-6xl tabular-nums" aria-live="polite" aria-label="Number of people">
              {members.length}
            </output>
            <Button size="icon-lg" variant="outline" className="size-14 rounded-full" aria-label="One person more" disabled={members.length >= MAX_PEOPLE} onClick={add}>
              <Plus />
            </Button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mt-8">
          <h2 className="heading text-3xl">Who is coming?</h2>
          <p className="mt-4 flex items-start gap-2 rounded-md bg-secondary px-3 py-3 text-sm text-secondary-foreground">
            <Info className="mt-0.5 size-4 shrink-0" /> {ELDER_DISCLAIMER}
          </p>
          <div className="mt-5 grid gap-4">
            {members.map((m, i) => (
              <fieldset key={i} className="rounded-lg border p-4">
                <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
                  Member {i + 1} {m.personId && m.personId === headPersonId ? <Pill tone="highlight">You</Pill> : null}
                </legend>
                <div className="grid gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor={`m-${i}-name`}>Name</Label>
                    <Input id={`m-${i}-name`} value={m.name} maxLength={80} onChange={(e) => patch(i, { name: e.target.value })} aria-invalid={errors[`member-${i}`] ? true : undefined} />
                    {errors[`member-${i}`] ? (
                      <p role="alert" className="text-xs font-medium text-destructive">
                        {errors[`member-${i}`]}
                      </p>
                    ) : null}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <YesNo id={`m-${i}-elder`} label="Elder?" checked={m.elder} onChange={(v) => patch(i, { elder: v })} />
                    <YesNo id={`m-${i}-wheel`} label="Uses a wheelchair?" checked={m.wheelchair} onChange={(v) => patch(i, { wheelchair: v })} />
                  </div>
                </div>
              </fieldset>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={add} disabled={members.length >= MAX_PEOPLE}>
              <Plus /> Add another person
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRemoving(true)} disabled={members.length <= 1}>
              <Minus /> Remove a person
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="mt-8">
          <h2 className="heading text-3xl">Check and save</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {members.length} {members.length === 1 ? "person" : "people"} from the {family.name} family.
          </p>
          <ul className="mt-5 divide-y rounded-lg border">
            {members.map((m, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="mr-auto font-medium">{m.name}</span>
                {m.personId && m.personId === headPersonId ? <Pill tone="highlight">You</Pill> : null}
                {m.elder ? <Pill tone="warning">Elder</Pill> : null}
                {m.wheelchair ? <Pill tone="primary">Wheelchair</Pill> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {step > 0 ? (
        <div className="mt-8 flex items-center justify-between gap-3 border-t pt-5">
          <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft /> Back
          </Button>
          {step === 3 ? (
            <Button size="lg" disabled={busy} onClick={() => void save()}>
              <Check /> {busy ? "Saving…" : "Save"}
            </Button>
          ) : (
            <Button
              size="lg"
              onClick={() => {
                if (step === 2 && !validate()) return;
                setStep((s) => s + 1);
              }}
            >
              Next <ArrowRight />
            </Button>
          )}
        </div>
      ) : null}

      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="heading text-2xl">Which member should be removed?</DialogTitle>
            <DialogDescription>You cannot remove yourself — you are the family head.</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2">
            {members.map((m, i) =>
              m.personId && m.personId === headPersonId ? null : (
                <li key={i}>
                  <Button
                    variant="outline"
                    className="w-full justify-between"
                    onClick={() => {
                      setMembers((list) => list.filter((_, k) => k !== i));
                      setErrors({});
                      setRemoving(false);
                    }}
                  >
                    {title(i)} <span className="text-xs text-destructive">Remove</span>
                  </Button>
                </li>
              ),
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </section>
  );
}
