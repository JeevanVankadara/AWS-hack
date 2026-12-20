import { CircleCheck, Plus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Field, InviteActions } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { inviteUrl } from "@/lib/format";
import { addFamily, addPerson, updateFamily, updatePerson } from "@/lib/store";
import type { Family, Marriage, Person, Side } from "@/lib/types";

const SIDES: Array<{ value: string; label: string }> = [
  { value: "bride", label: "Bride" },
  { value: "groom", label: "Groom" },
  { value: "none", label: "Not set" },
];

function SidePicker({ value, onChange }: { value: Side; onChange: (s: Side) => void }) {
  return (
    <RadioGroup
      value={value ?? "none"}
      onValueChange={(v) => onChange(v === "bride" || v === "groom" ? v : null)}
      className="flex flex-wrap gap-4"
      aria-label="Side"
    >
      {SIDES.map((s) => (
        <div key={s.value} className="flex items-center gap-2">
          <RadioGroupItem value={s.value} id={`side-${s.value}`} />
          <Label htmlFor={`side-${s.value}`} className="font-normal">
            {s.label}
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}

export function AddFamilyDialog({ marriage, trigger }: { marriage: Marriage; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [side, setSide] = useState<Side>(null);
  const [error, setError] = useState<string | undefined>();
  const [created, setCreated] = useState<Family | null>(null);

  const reset = () => {
    setName("");
    setSide(null);
    setError(undefined);
    setCreated(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await addFamily(marriage.id, { name, side });
    if (!res.ok) {
      setError(res.errors["name"] ?? res.errors["form"]);
      return;
    }
    setCreated(res.family);
    toast.success("Family added");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus /> Add family
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle className="heading flex items-center gap-2 text-2xl">
                <CircleCheck className="size-5 text-success" /> {created.name} family added
              </DialogTitle>
              <DialogDescription>Send this link to the family. The first person to open it becomes the family head.</DialogDescription>
            </DialogHeader>
            <Input readOnly value={inviteUrl(created.joinCode)} aria-label="Invite link" onFocus={(e) => e.target.select()} />
            <InviteActions code={created.joinCode} familyName={created.name} marriageTitle={marriage.title} />
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={reset}>
                Add another family
              </Button>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
            <DialogHeader>
              <DialogTitle className="heading text-2xl">Add family</DialogTitle>
              <DialogDescription>You will get an invite link for this family right away.</DialogDescription>
            </DialogHeader>
            <Field id="family-name" label="Family name" error={error}>
              <Input id="family-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sharma" maxLength={80} aria-invalid={error ? true : undefined} autoFocus />
            </Field>
            <div className="grid gap-2">
              <span className="text-sm font-medium">Side</span>
              <SidePicker value={side} onChange={setSide} />
            </div>
            <DialogFooter>
              <Button type="submit">Save family</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function EditFamilyDialog({ family, open, onOpenChange }: { family: Family; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [name, setName] = useState(family.name);
  const [side, setSide] = useState<Side>(family.side);
  const [error, setError] = useState<string | undefined>();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await updateFamily(family.familyId, { name, side });
    if (!res.ok) {
      setError(res.errors["name"] ?? res.errors["form"]);
      return;
    }
    toast.success("Family saved");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="heading text-2xl">Edit family</DialogTitle>
            <DialogDescription>Change the family name or the side it belongs to.</DialogDescription>
          </DialogHeader>
          <Field id="edit-family-name" label="Family name" error={error}>
            <Input id="edit-family-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-invalid={error ? true : undefined} />
          </Field>
          <div className="grid gap-2">
            <span className="text-sm font-medium">Side</span>
            <SidePicker value={side} onChange={setSide} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function YesNo({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2.5">
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
      <div className="flex items-center gap-2 text-sm">
        <span className="w-7 text-right text-muted-foreground" aria-hidden="true">
          {checked ? "Yes" : "No"}
        </span>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </div>
    </div>
  );
}

export function PersonDialog({
  familyId,
  person,
  open,
  onOpenChange,
  needsLocked = false,
}: {
  familyId: string;
  person: Person | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** The seating is locked: only the name can be changed. */
  needsLocked?: boolean;
}) {
  const [name, setName] = useState(person?.name ?? "");
  const [elder, setElder] = useState(person?.elder ?? false);
  const [wheelchair, setWheelchair] = useState(person?.wheelchair ?? false);
  const [error, setError] = useState<string | undefined>();

  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const input = { name, elder, wheelchair };
    setBusy(true);
    const res = person ? await updatePerson(person.personId, input) : await addPerson(familyId, input);
    setBusy(false);
    if (!res.ok) {
      setError(res.errors["name"] ?? res.errors["form"]);
      return;
    }
    toast.success("Member saved");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="heading text-2xl">{person ? "Edit member" : "Add member"}</DialogTitle>
            <DialogDescription>
              We ask about elders only to keep them away from cold window tables. Wheelchair users are seated near the doors with extra space.
            </DialogDescription>
          </DialogHeader>
          <Field id="person-name" label="Name" error={error}>
            <Input id="person-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-invalid={error ? true : undefined} autoFocus />
          </Field>
          {needsLocked ? (
            <p className="rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">
              The seating is locked, so only the name can be changed. Ask the organiser to change elder or wheelchair needs.
            </p>
          ) : (
            <>
              <YesNo id="person-elder" label="Elder?" checked={elder} onChange={setElder} />
              <YesNo id="person-wheelchair" label="Uses a wheelchair?" checked={wheelchair} onChange={setWheelchair} />
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save member"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
