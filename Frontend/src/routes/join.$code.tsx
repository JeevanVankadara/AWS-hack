import { Link, createFileRoute } from "@tanstack/react-router";
import { CircleCheck, LinkIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { currentUser, findInvite, joinFamily, useApp, type Invite, type JoinOutcome } from "@/lib/store";

export const Route = createFileRoute("/join/$code")({
  head: () => ({
    meta: [
      { title: "Join your family — Mandap" },
      { name: "description", content: "Open your family's wedding invitation link to tell the organiser who is coming." },
      { property: "og:title", content: "Join your family — Mandap" },
      { property: "og:description", content: "Open your family's wedding invitation link to tell the organiser who is coming." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Join,
});

function Join() {
  const { code } = Route.useParams();
  const app = useApp();
  const user = currentUser(app);
  const [outcome, setOutcome] = useState<JoinOutcome | null>(null);
  const [joinedMarriageId, setJoinedMarriageId] = useState<string | null>(null);
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    findInvite(code)
      .then((i) => live && setInvite(i))
      .catch((err: Error) => live && setLoadError(err.message));
    return () => {
      live = false;
    };
  }, [code]);

  if (loadError) {
    return (
      <AuthLayout title="Could not open the invitation" subtitle={loadError}>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </AuthLayout>
    );
  }

  if (!app || invite === undefined) {
    return (
      <AuthLayout title="Opening your invitation…">
        <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-11" />
        </div>
      </AuthLayout>
    );
  }

  if (!invite || outcome === "invalid") {
    return (
      <AuthLayout title="This link is not valid" subtitle="Ask the organiser for a new one.">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LinkIcon className="size-4" /> Invitation code: {code}
        </div>
      </AuthLayout>
    );
  }

  const { family, marriage } = invite;
  const next = `/join/${code}`;
  const familyLink = (label: string) => (
    <Button asChild size="lg" className="w-full">
      <Link to="/marriages/$id/families/$familyId" params={{ id: joinedMarriageId ?? marriage.id, familyId: family.familyId }}>
        {label}
      </Link>
    </Button>
  );
  // Joining again is safe: the API answers with the same role, so there is no separate "already" check here.
  const already = false;

  if (outcome === "head") {
    return (
      <AuthLayout title={`You are the head of the ${family.name} family`} subtitle="Please add your family members.">
        <p className="mb-4 flex items-center gap-2 text-sm text-success">
          <CircleCheck className="size-4" /> You have joined {marriage.title}'s wedding
        </p>
        {familyLink("Add family members")}
      </AuthLayout>
    );
  }
  if (outcome === "member") {
    return (
      <AuthLayout title={`You have joined the ${family.name} family`} subtitle="Your family head will manage the details.">
        {familyLink("View family")}
      </AuthLayout>
    );
  }
  if (already || outcome === "already") {
    return (
      <AuthLayout title="You're already part of this family" subtitle={`${family.name} family · ${marriage.title}'s wedding`}>
        {familyLink("Open")}
      </AuthLayout>
    );
  }

  if (!user) {
    return (
      <AuthLayout
        title={`${marriage.title}'s wedding`}
        subtitle={
          <>
            {formatDate(marriage.date)} · You are invited as part of the <span className="font-semibold text-foreground">{family.name} family</span>.
          </>
        }
      >
        <div className="grid gap-3">
          <Button asChild size="lg">
            <Link to="/signup" search={{ next }}>
              Sign up
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/login" search={{ next }}>
              I already have an account
            </Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Join your family" subtitle={`Signed in as ${user.email}`}>
      <p className="text-lg">
        Join the <strong>{family.name} family</strong> for <strong>{marriage.title}'s wedding</strong>?
      </p>
      {joinError ? (
        <p role="alert" className="mt-4 text-sm font-medium text-destructive">
          {joinError}
        </p>
      ) : null}
      <Button
        size="lg"
        className="mt-6 w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setJoinError(null);
          const res = await joinFamily(code);
          setBusy(false);
          // 409: the organiser's own marriage, or already in another family of this marriage.
          if (res.error) {
            setJoinError(res.error);
            return;
          }
          if (res.marriageId) setJoinedMarriageId(res.marriageId);
          setOutcome(res.outcome);
        }}
      >
        {busy ? "Joining…" : "Join"}
      </Button>
    </AuthLayout>
  );
}
