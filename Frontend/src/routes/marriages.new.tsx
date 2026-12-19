import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Info } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ErrorState, Field, FormError } from "@/components/common";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createMarriage } from "@/lib/store";
import type { FieldErrors } from "@/lib/types";

export const Route = createFileRoute("/marriages/new")({
  head: () => ({
    meta: [
      { title: "Create marriage — Mandap" },
      { name: "description", content: "Create a marriage to start inviting families and planning the seating." },
      { property: "og:title", content: "Create marriage — Mandap" },
      { property: "og:description", content: "Create a marriage to start inviting families and planning the seating." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewMarriage,
});

function NewMarriage() {
  const { user } = useSession();
  const navigate = useNavigate();
  const [form, setForm] = useState({ brideName: "", groomName: "", title: "", date: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (!user.canOrganise) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-8">
        <ErrorState message="This account is not an organiser account yet. Go to My Marriages and choose “I'm organising a wedding”." />
      </main>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await createMarriage(form);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    toast.success("Marriage created");
    void navigate({ to: "/marriages/$id", params: { id: res.id } });
  };

  const fallbackTitle = `${form.brideName.trim() || "Bride"} & ${form.groomName.trim() || "Groom"}`;

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8">
      <h1 className="heading text-4xl">Create marriage</h1>
      <form onSubmit={(e) => void submit(e)} noValidate className="surface mt-6 grid gap-4 p-6">
        <FormError message={errors["form"]} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="brideName" label="Bride's name" error={errors["brideName"]}>
            <Input id="brideName" value={form.brideName} onChange={set("brideName")} maxLength={80} required aria-invalid={errors["brideName"] ? true : undefined} />
          </Field>
          <Field id="groomName" label="Groom's name" error={errors["groomName"]}>
            <Input id="groomName" value={form.groomName} onChange={set("groomName")} maxLength={80} required aria-invalid={errors["groomName"] ? true : undefined} />
          </Field>
        </div>
        <Field id="title" label={<>Title <span className="font-normal text-muted-foreground">(optional)</span></>} error={errors["title"]}>
          <Input id="title" value={form.title} onChange={set("title")} maxLength={120} placeholder={fallbackTitle} aria-invalid={errors["title"] ? true : undefined} />
        </Field>
        <Field id="date" label="Date" error={errors["date"]}>
          <Input id="date" type="date" value={form.date} onChange={set("date")} required aria-invalid={errors["date"] ? true : undefined} />
        </Field>
        <p className="flex items-start gap-2 rounded-md bg-muted px-3 py-2.5 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" /> All marriages use the main hall: 40 tables, 400 seats.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline">
            <Link to="/marriages">Cancel</Link>
          </Button>
          <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create marriage"}</Button>
        </div>
      </form>
    </main>
  );
}
