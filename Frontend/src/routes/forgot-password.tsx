import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { AuthLayout } from "@/components/auth-layout";
import { Field, FormError } from "@/components/common";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseAuthSearch } from "@/lib/search";
import { requestReset, resetPassword } from "@/lib/store";
import type { FieldErrors } from "@/lib/types";

export const Route = createFileRoute("/forgot-password")({
  validateSearch: parseAuthSearch,
  head: () => ({
    meta: [
      { title: "Reset your password — Mandap" },
      { name: "description", content: "Get a code by email and choose a new password for your Mandap account." },
      { property: "og:title", content: "Reset your password — Mandap" },
      { property: "og:description", content: "Get a code by email and choose a new password for your Mandap account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Forgot,
});

function Forgot() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState(search.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const res = await requestReset(email);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    setErrors({});
    setStep(2);
    toast.success("Code sent");
  };

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    const res = await resetPassword({ email, code, password, confirm });
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    toast.success("Password changed");
    void navigate({ to: "/login", search: { email: email.trim().toLowerCase() } });
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle={step === 1 ? "Step 1 of 2 — we will email you a code." : `Step 2 of 2 — enter the code we sent to ${email}.`}
      footer={
        <Link to="/login" className="font-medium text-primary underline underline-offset-4">
          Back to log in
        </Link>
      }
    >
      {step === 1 ? (
        <form onSubmit={(e) => void send(e)} noValidate className="grid gap-4">
          <FormError message={errors["form"]} />
          <Field id="email" label="Email" error={errors["email"]}>
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={errors["email"] ? true : undefined} />
          </Field>
          <Button type="submit" size="lg">
            Send code
          </Button>
        </form>
      ) : (
        <form onSubmit={(e) => void reset(e)} noValidate className="grid gap-4">
          <FormError message={errors["form"]} />
          <Field id="code" label="Code" error={errors["code"]}>
            <Input id="code" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={errors["code"] ? true : undefined} />
          </Field>
          <Field id="password" label="New password" error={errors["password"]} hint="At least 8 characters with a number and upper and lower case letters.">
            <PasswordInput id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={errors["password"] ? true : undefined} />
          </Field>
          <Field id="confirm" label="Confirm new password" error={errors["confirm"]}>
            <PasswordInput id="confirm" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={errors["confirm"] ? true : undefined} />
          </Field>
          <Button type="submit" size="lg">
            Reset password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
