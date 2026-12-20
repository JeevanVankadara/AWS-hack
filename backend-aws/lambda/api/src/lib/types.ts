import type { CheckReport } from './rules';
import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';

/** Event shape for HTTP API routes protected by the Cognito JWT authorizer. */
export type AuthedEvent = APIGatewayProxyEventV2WithJWTAuthorizer;
export type ApiResult = APIGatewayProxyStructuredResultV2;

/** Worked out from the wedding date (see lib/status.ts); never stored. */
export type MarriageStatus = 'Completed' | 'Ongoing' | 'Going to happen';

/** What the signed-in user is in a marriage. "head" is worked out from the family's headUserId. */
export type MarriageRole = 'organiser' | 'head' | 'member';

/** Account type saved in the user's profile. */
export type UserType = 'organiser' | 'attendant';

/** Every item in the single table has these keys. */
interface Keys {
  PK: string;
  SK: string;
}

// ---------- Marriage: PK = MARRIAGE#<id>, SK = META ----------

/** Marriage fields that are saved. There is one venue, so it is not stored. */
interface MarriageFields {
  marriageId: string;
  title: string;
  brideName: string;
  groomName: string;
  /** Wedding date, YYYY-MM-DD. */
  date: string;
  /**
   * Set by the organiser once the seating is final. While true, family heads cannot change how many
   * people come (add or remove people, change RSVP) or their elder/wheelchair needs. Missing = unlocked.
   */
  seatingLocked?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A marriage as returned by the API. */
export interface Marriage extends MarriageFields {
  status: MarriageStatus;
  seatingLocked: boolean;
}

/** Body accepted by POST /marriages. */
export interface CreateMarriageInput {
  title: string;
  brideName: string;
  groomName: string;
  date: string;
}

export interface MarriageItem extends MarriageFields, Keys {
  entity: 'Marriage';
}

// ---------- Membership: PK = MARRIAGE#<id>, SK = MEMBER#<userId> ----------
// GSI1PK = USER#<userId>, GSI1SK = MARRIAGE#<id> lists "my marriages" without storing the fact twice.

export interface MemberItem extends Keys {
  entity: 'Member';
  marriageId: string;
  userId: string;
  /** "guest" = joined through a family link. Whether a guest is head is on the family item. */
  role: 'organiser' | 'guest';
  familyId?: string;
  GSI1PK: string;
  GSI1SK: string;
  joinedAt: string;
}

// ---------- Family: PK = MARRIAGE#<id>, SK = FAMILY#<familyId> ----------
// GSI1PK = JOIN#<code> finds the family from its join link. The code is stored only there.

/** Which side of the wedding a family is from. null = not set yet. */
export type FamilySide = 'bride' | 'groom';

/** Whether the family is coming. New families start at "yes". */
export type FamilyRsvp = 'yes' | 'no';

export interface FamilyItem extends Keys {
  entity: 'Family';
  marriageId: string;
  familyId: string;
  name: string;
  /** Saved as null until someone sets it. Older items may not have it at all. */
  side?: FamilySide | null;
  /** Older items may not have it; they count as "yes". */
  rsvp?: FamilyRsvp;
  /** Set once, by the first person who joins. */
  headUserId?: string;
  /** Organiser only: a close family of the bride or groom, seated nearer the stage. Missing = no. */
  close?: boolean;
  GSI1PK: string;
  GSI1SK: 'FAMILY';
  createdAt: string;
  updatedAt: string;
}

export interface Family {
  familyId: string;
  name: string;
  side: FamilySide | null;
  rsvp: FamilyRsvp;
  /** True once at least one person has joined through the link (the head). */
  joined: boolean;
  joinCode: string;
  /** Organiser only (never sent to heads): a close family, seated nearer the stage. */
  close?: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---------- Person (a seat): PK = MARRIAGE#<id>, SK = PERSON#<familyId>#<personId> ----------

export interface PersonItem extends Keys {
  entity: 'Person';
  marriageId: string;
  familyId: string;
  personId: string;
  name: string;
  elder: boolean;
  wheelchair: boolean;
  /** Set when the person joined with their own account. */
  userId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  personId: string;
  name: string;
  elder: boolean;
  wheelchair: boolean;
  hasAccount: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Fields a head may send when adding or editing a person. */
export interface PersonInput {
  name?: string;
  elder?: boolean;
  wheelchair?: boolean;
}

// ---------- Relation: PK = MARRIAGE#<id>, SK = REL#<familyA>#<familyB> ----------
// Entered only by the organiser and seen only by them. familyA < familyB, so a pair has at most one relation.

/** "dislike": never at the same table, and as far apart as possible. "together": same table if possible, else next to each other. */
export type RelationType = 'dislike' | 'together';

export interface RelationItem extends Keys {
  entity: 'Relation';
  marriageId: string;
  /** The smaller of the two family ids. */
  familyA: string;
  /** The larger of the two family ids. */
  familyB: string;
  type: RelationType;
  /** Private note for the organiser, such as "property dispute". */
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Relation {
  type: RelationType;
  familyA: { familyId: string; name: string };
  familyB: { familyId: string; name: string };
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---------- Seating plan: PK = MARRIAGE#<id>, SK = PLAN#<version> ----------
// Written by the solver Lambda (lambda/solver). At most one draft exists: the newest version.

export type PlanMode = 'adjust' | 'fresh';

export interface PlanProblem {
  id: string;
  kind: 'elder-cold' | 'wheelchair-far' | 'apart' | 'together' | 'split' | 'unseated';
  text: string;
  table: string | null;
  familyId: string;
}

export interface Plan {
  version: number;
  status: 'draft' | 'approved';
  mode: PlanMode;
  /** personId -> seat. A wheelchair user also takes the next seat number. */
  seats: Record<string, { table: string; seat: number }>;
  /** familyId -> why the family sits there. Organiser only: it names other families. */
  reasons: Record<string, string[]>;
  /** Organiser only. */
  problems: PlanProblem[];
  confidence: number;
  /** People whose seat changed since the plan this one started from. */
  movedIds: string[];
  createdAt: string;
  /** The rule checker's report (lib/rules.ts), made automatically when the plan was made. Organiser only. */
  check?: CheckReport & { marriageId: string; checkedAt: string };
}

export interface PlanItem extends Plan, Keys {
  entity: 'Plan';
  marriageId: string;
}

// ---------- Solver run: PK = MARRIAGE#<id>, SK = PLANRUN (only the latest) ----------

export type PlanRunStatus = 'running' | 'done' | 'failed';

export interface PlanRun {
  runId: string;
  status: PlanRunStatus;
  mode: PlanMode;
  startedAt: string;
  /** The plan it made, once done. */
  version: number | null;
}

export interface PlanRunItem extends Omit<PlanRun, 'version'>, Keys {
  entity: 'PlanRun';
  marriageId: string;
  version?: number | null;
}

// ---------- Profile: PK = USER#<userId>, SK = PROFILE ----------

export interface ProfileItem extends Keys {
  entity: 'User';
  userId: string;
  userType: UserType;
  email?: string;
  createdAt: string;
  updatedAt: string;
}

export type TableItem = MarriageItem | MemberItem | FamilyItem | PersonItem | RelationItem | PlanItem | PlanRunItem | ProfileItem;
