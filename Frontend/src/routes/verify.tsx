import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { parseAuthSearch } from "@/lib/search";
import { resendCode, verifyEmail } from "@/lib/store";

export const Route = createFileRoute("/verify")({
  validateSearch: parseAuthSearch,
  head: () => ({
    meta: [
      { title: "Verify your email — Mandap" },
      { name: "description", content: "Enter the 6-digit code we emailed you to finish creating your Mandap account." },
      { property: "og:title", content: "Verify your email — Mandap" },
      { property: "og:description", content: "Enter the 6-digit code we emailed you to finish creating your Mandap account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Verify,
});

function Verify() {
  const { email, next } = Route.useSearch();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  if (!email) {
    return (
      <AuthLayout title="Verify your email" subtitle="We need to know which email to verify.">
        <Button asChild>
          <Link to="/signup">Go to sign up</Link>
        </Button>
      </AuthLayout>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length < 6) {
      setError("Enter all 6 digits of the code.");
      return;
    }
    setBusy(true);
    const res = await verifyEmail(email, code);
    setBusy(false);
    if (!res.ok) {
      setError(res.errors["code"]);
      return;
    }
    void navigate({ to: "/login", search: { email, verified: true, ...(next ? { next } : {}) } });
  };

  return (
    <AuthLayout
      title="Verify your email"
      subtitle={
        <>
          We sent a 6-digit code to <span className="font-semibold text-foreground">{email}</span>
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
        <div className="grid gap-2">
          <InputOTP maxLength={6} value={code} onChange={(v) => { setCode(v); setError(undefined); }} aria-label="6-digit code" inputMode="numeric">
            <InputOTPGroup>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
              ))}
            </InputOTPGroup>
          </InputOTP>
          {error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">The email can take a minute. Check your spam folder too.</p>
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? "Verifying…" : "Verify"}
        </Button>
        <Button
          type="button"
          variant="link"
          disabled={wait > 0}
          onClick={async () => {
            setWait(30);
            const res = await resendCode(email);
            if (res.ok) toast.success("Code sent again");
            else setError(res.errors["code"]);
          }}
        >
          {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
        </Button>
      </form>
    </AuthLayout>
  );
}
