import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { CircleCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { AuthLayout } from "@/components/auth-layout";
import { Field, FormError } from "@/components/common";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseAuthSearch } from "@/lib/search";
import { currentUser, login, useApp } from "@/lib/store";
import type { FieldErrors } from "@/lib/types";

export const Route = createFileRoute("/login")({
  validateSearch: parseAuthSearch,
  head: () => ({
    meta: [
      { title: "Log in — Mandap" },
      { name: "description", content: "Log in to Mandap to manage your wedding seating or your family's details." },
      { property: "og:title", content: "Log in — Mandap" },
      { property: "og:description", content: "Log in to Mandap to manage your wedding seating or your family's details." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Login,
});

function Login() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const app = useApp();
  const user = currentUser(app);
  const [email, setEmail] = useState(search.email ?? "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    if (search.next) router.history.replace(search.next);
    else void navigate({ to: "/marriages", replace: true });
  }, [user, search.next, navigate, router]);

  const attempt = async (e: string, p: string) => {
    setBusy(true);
    const res = await login(e, p);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.errors);
      return;
    }
    if (res.needsVerify) {
      void navigate({ to: "/verify", search: { email: e.trim().toLowerCase(), ...(search.next ? { next: search.next } : {}) } });
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void attempt(email, password);
  };

  return (
    <AuthLayout
      title="Log in"
      subtitle="Welcome back."
      footer={
        <Link to="/signup" search={search.next ? { next: search.next } : {}} className="font-medium text-primary underline underline-offset-4">
          Create an account
        </Link>
      }
    >
      <form onSubmit={submit} noValidate className="grid gap-4">
        {search.verified ? (
          <p className="flex items-center gap-2 rounded-md bg-success-soft px-3 py-2 text-sm text-success">
            <CircleCheck className="size-4 shrink-0" /> Email verified, please log in
          </p>
        ) : null}
        <FormError message={errors["form"]} />
        <Field id="email" label="Email" error={errors["email"]}>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={errors["email"] ? true : undefined} />
        </Field>
        <Field id="password" label="Password" error={errors["password"]}>
          <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={errors["password"] ? true : undefined} />
        </Field>
        <Button type="submit" size="lg" disabled={!app || busy}>
          {busy ? "Logging in…" : "Log in"}
        </Button>
        <Link to="/forgot-password" search={email ? { email } : {}} className="text-center text-sm font-medium text-primary underline underline-offset-4">
          Forgot password?
        </Link>
      </form>

    </AuthLayout>
  );
}
