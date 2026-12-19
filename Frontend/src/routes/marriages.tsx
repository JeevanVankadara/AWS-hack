import { Link, Outlet, createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { ChevronDown, LogOut } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import { ListSkeleton, Logo } from "@/components/common";
import { SessionContext } from "@/components/session";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { currentUser, logout, useApp } from "@/lib/store";

export const Route = createFileRoute("/marriages")({
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  component: SignedInLayout,
});

function SignedInLayout() {
  const app = useApp();
  const user = currentUser(app);
  const navigate = useNavigate();
  const pathname = useLocation({ select: (l) => l.pathname });

  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (!app) return;
    if (user) {
      wasSignedIn.current = true;
      return;
    }
    // Logging out goes home; opening a signed-in page while signed out asks to log in first.
    if (wasSignedIn.current) void navigate({ to: "/", replace: true });
    else void navigate({ to: "/login", search: { next: pathname }, replace: true });
  }, [app, user, navigate, pathname]);

  const session = useMemo(() => (app && user ? { app, user } : null), [app, user]);

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur" data-print-hide>
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-4">
          <Link to="/marriages" aria-label="Mandap — My Marriages">
            <Logo />
          </Link>
          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="max-w-[60vw] gap-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden truncate sm:inline">{user.email}</span>
                  <ChevronDown />
                  <span className="sr-only">User menu</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>
                  <span className="block truncate">{user.name}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">{user.email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => void logout()}
                >
                  <LogOut /> Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </header>
      {session ? (
        <SessionContext.Provider value={session}>
          <Outlet />
        </SessionContext.Provider>
      ) : (
        <div className="mx-auto w-full max-w-7xl px-4 py-8">
          <ListSkeleton />
        </div>
      )}
    </div>
  );
}
