export type Role = "organiser" | "head" | "member";
export type Side = "bride" | "groom" | null;
export type Rsvp = "yes" | "no" | null;
export type RelationType = "dislike" | "together";

export interface User {
  /** Cognito user id (sub). */
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Profile userType "organiser" on the server: may create marriages. */
  canOrganise: boolean;
}

export interface SeatRef {
  table: string;
  seat: number; // 1-10
}

export type ProblemKind =
  "elder-cold" | "wheelchair-far" | "apart" | "together" | "split" | "unseated";

export interface Problem {
  id: string;
  kind: ProblemKind;
  text: string;
  table: string | null;
  familyId: string;
}

export interface Plan {
  version: number;
  status: "draft" | "approved";
  mode: "adjust" | "fresh";
  createdAt: string;
  seats: Record<string, SeatRef>;
  reasons: Record<string, string[]>;
  problems: Problem[];
  confidence: number;
  movedIds: string[];
}

export interface Marriage {
  id: string;
  brideName: string;
  groomName: string;
  title: string;
  date: string; // YYYY-MM-DD
  /** The signed-in user's role in this marriage (from the API). */
  role: Role;
  /** The family the signed-in user belongs to; null for the organiser. */
  myFamily: { familyId: string; name: string } | null;
  /** Seating plans are kept in this browser until the solver runs on the server. */
  plans: Plan[];
  createdAt: string;
}

export interface Family {
  familyId: string;
  marriageId: string;
  name: string;
  side: Side;
  rsvp: Rsvp;
  joinCode: string;
  close: boolean;
  /** True once someone has opened the link and become head. */
  joined: boolean;
  headName: string | null;
  headPersonId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  personId: string;
  familyId: string;
  name: string;
  elder: boolean;
  wheelchair: boolean;
  /** The person joined with their own account. */
  hasAccount: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Relation {
  marriageId: string;
  a: string;
  b: string;
  type: RelationType;
  note: string;
}

export interface AppState {
  /** The signed-in user, or null when signed out. */
  user: User | null;
  marriages: Marriage[];
  /** Marriage ids whose families (and relations, for the organiser) have been loaded. */
  loaded: string[];
  families: Family[];
  people: Person[];
  relations: Relation[];
}

export type FieldErrors = Record<string, string>;
