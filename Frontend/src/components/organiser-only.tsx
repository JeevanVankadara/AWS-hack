import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/common";
import { useMarriage } from "@/components/session";
import { Button } from "@/components/ui/button";

/** Hides organiser pages from families. The real check belongs on the server. */
export function OrganiserOnly({ children }: { children: ReactNode }) {
  const { role, family, marriage } = useMarriage();
  if (role === "organiser") return <>{children}</>;
  return (
    <EmptyState
      icon={Lock}
      title="Only the organiser can open this page"
      text="You can see your own family's details and, later, your seat."
      action={
        family ? (
          <Button asChild>
            <Link to="/marriages/$id/families/$familyId" params={{ id: marriage.id, familyId: family.familyId }}>
              Open my family
            </Link>
          </Button>
        ) : undefined
      }
    />
  );
}
