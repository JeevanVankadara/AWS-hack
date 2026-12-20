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
  /** The server's rule checker report, made automatically with every new plan. Organiser only. */
  check?: PlanCheck;
}

/** What the rule checker on the server says about a plan (backend lib/rules.ts). */
export interface PlanCheck {
  /** 0-100. 100 = every rule held. */
  score: number;
  /** False when a must-follow rule is broken. */
  valid: boolean;
  relationScore: number;
  checkedAt: string;
  summary: { hardViolations: number; softViolations: number; seated: number; unseated: number };
  violations: { rule: string; kind: "hard" | "soft"; message: string; penalty: number }[];
}

/** The latest run of the solver on the server. */
export interface PlanRun {
  runId: string;
  status: "running" | "done" | "failed";
  mode: "adjust" | "fresh";
  startedAt: string;
  version: number | null;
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
  /** The latest approved plan and, for the organiser, the draft after it. Empty until the marriage is loaded. */
  plans: Plan[];
  /** Organiser only: whether the server is making a plan. */
  planRun: PlanRun | null;
  /** The organiser locked the seating: heads cannot add or remove people, change RSVP or elder/wheelchair. */
  seatingLocked: boolean;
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
