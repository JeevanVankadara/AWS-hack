import { createContext, useContext } from "react";

import type { AppState, Family, Marriage, Role, User } from "@/lib/types";

export interface Session {
  app: AppState;
  user: User;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used on a signed-in page");
  return s;
}

export interface MarriageSession {
  marriage: Marriage;
  role: Role;
  /** The signed-in person's own family; null for the organiser. */
  family: Family | null;
}

export const MarriageContext = createContext<MarriageSession | null>(null);

export function useMarriage(): MarriageSession {
  const m = useContext(MarriageContext);
  if (!m) throw new Error("useMarriage must be used inside a marriage page");
  return m;
}
