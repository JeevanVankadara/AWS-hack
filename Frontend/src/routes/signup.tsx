import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Circle } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AuthLayout } from "@/components/auth-layout";
import { Field, FormError } from "@/components/common";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { parseAuthSearch } from "@/lib/search";
import { PASSWORD_RULES, signUp } from "@/lib/store";
import type { FieldErrors } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/signup")({
  validateSearch: parseAuthSearch,
  head: () => ({
    meta: [
      { title: "Sign up — Mandap" },
      { name: "description", content: "Create your Mandap account to plan wedding seating or join your family." },
      { property: "og:title", content: "Sign up — Mandap" },
      { property: "og:description", content: "Create your Mandap account to plan wedding seating or join your family." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SignUp,
});

function SignUp() {
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const viaInvite = Boolean(next?.startsWith("/join/"));
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [organiser, setOrganiser] = useState(!viaInvite);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await signUp({ ...form, organiser });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    void navigate({ to: "/verify", search: { email: form.email.trim().toLowerCase(), ...(next ? { next } : {}) } });
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="One account works for every marriage you organise or are invited to."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" search={next ? { next } : {}} className="font-medium text-primary underline underline-offset-4">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
        <FormError message={errors["form"]} />
        <Field id="name" label="Full name" error={errors["name"]}>
          <Input id="name" autoComplete="name" value={form.name} onChange={set("name")} aria-invalid={errors["name"] ? true : undefined} />
        </Field>
        <Field id="email" label="Email" error={errors["email"]}>
          <Input id="email" type="email" autoComplete="email" value={form.email} onChange={set("email")} aria-invalid={errors["email"] ? true : undefined} />
        </Field>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">What brings you here?</legend>
          <RadioGroup value={organiser ? "organiser" : "guest"} onValueChange={(v) => setOrganiser(v === "organiser")} className="grid gap-2">
            <label htmlFor="intent-organiser" className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm">
              <RadioGroupItem value="organiser" id="intent-organiser" /> I'm organising a wedding
            </label>
            <label htmlFor="intent-guest" className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm">
              <RadioGroupItem value="guest" id="intent-guest" /> My family was invited to a wedding
            </label>
          </RadioGroup>
        </fieldset>
        <Field id="password" label="Password" error={errors["password"]}>
          <PasswordInput id="password" autoComplete="new-password" value={form.password} onChange={set("password")} aria-invalid={errors["password"] ? true : undefined} />
          <ul className="mt-1 grid gap-1 text-xs" aria-label="Password rules">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(form.password);
              return (
                <li key={r.id} className={cn("flex items-center gap-1.5", ok ? "text-success" : "text-muted-foreground")}>
                  {ok ? <Check className="size-3.5" /> : <Circle className="size-3.5" />}
                  {r.label}
                  <span className="sr-only">{ok ? " — met" : " — not met yet"}</span>
                </li>
              );
            })}
          </ul>
        </Field>
        <Field id="confirm" label="Confirm password" error={errors["confirm"]}>
          <PasswordInput id="confirm" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} aria-invalid={errors["confirm"] ? true : undefined} />
        </Field>
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </AuthLayout>
  );
}
