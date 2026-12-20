import { useSyncExternalStore } from "react";

import { ApiError, api, type ApiFamily, type ApiFamilyDetail, type ApiJoinPreview, type ApiMarriage, type ApiPerson, type ApiRelation } from "./api";
import {
  authErrorMessage,
  cognitoConfirm,
  cognitoConfirmReset,
  cognitoRequestReset,
  cognitoResend,
  cognitoSignIn,
  cognitoSignOut,
  cognitoSignUp,
  configureAuth,
  currentProfile,
  type CognitoProfile,
} from "./auth";
import { TOTAL_SEATS, seatsNeeded } from "./hall";
import type { AppState, Family, FieldErrors, Marriage, Person, Plan, PlanRun, Relation, RelationType, Role, Rsvp, Side, User } from "./types";

/**
 * The app's data, read from the real API (Cognito + API Gateway + DynamoDB).
 * Pages read it synchronously through useApp(); every change goes to the API first and the
 * store is refreshed from the server's answer, so what you see is what is saved.
 * Seating plans are made and kept on the server too.
 */

let state: AppState | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function set(fn: (s: AppState) => AppState) {
  if (!state) return;
  state = fn(state);
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const EMPTY: AppState = { user: null, marriages: [], loaded: [], families: [], people: [], relations: [] };

/** The whole app state, or null until the browser has checked who is signed in. */
export function useApp(): AppState | null {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
}

export function getState(): AppState | null {
  return state;
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; errors: FieldErrors };
const fail = (errors: FieldErrors): { ok: false; errors: FieldErrors } => ({ ok: false, errors });

function apiFail(err: unknown): { ok: false; errors: FieldErrors } {
  if (err instanceof ApiError) return fail(err.toFieldErrors());
  return fail({ form: (err as Error | null)?.message ?? "Something went wrong." });
}

// ------------------------------------------------------------ mapping

function toMarriage(m: ApiMarriage, old: Marriage | undefined, myFamily?: Marriage["myFamily"]): Marriage {
  return {
    id: m.marriageId,
    brideName: m.brideName,
    groomName: m.groomName,
    title: m.title,
    date: m.date,
    role: m.role,
    myFamily: myFamily !== undefined ? myFamily : (old?.myFamily ?? null),
    plans: old?.plans ?? [],
    planRun: old?.planRun ?? null,
    seatingLocked: Boolean(m.seatingLocked),
    createdAt: m.createdAt,
  };
}

function toFamily(marriageId: string, f: ApiFamily | ApiFamilyDetail): Family {
  const head = "head" in f ? f.head : null;
  return {
    familyId: f.familyId,
    marriageId,
    name: f.name,
    side: f.side,
    rsvp: f.rsvp,
    joinCode: f.joinCode,
    close: f.close ?? false,
    joined: f.joined,
    headName: head?.name ?? null,
    headPersonId: head?.personId ?? null,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

function toPerson(familyId: string, p: ApiPerson): Person {
  return { personId: p.personId, familyId, name: p.name, elder: p.elder, wheelchair: p.wheelchair, hasAccount: p.hasAccount, createdAt: p.createdAt, updatedAt: p.updatedAt };
}

function toRelation(marriageId: string, r: ApiRelation): Relation {
  return { marriageId, a: r.familyA.familyId, b: r.familyB.familyId, type: r.type, note: r.note ?? "" };
}

// ---------------------------------------------------------------- loading

const ORGANISER_INTENT = "mandap-organiser-intent";

/** Remembers, between sign-up and the first log-in, that this email signed up to organise. */
function rememberOrganiserIntent(email: string) {
  try {
    window.localStorage.setItem(ORGANISER_INTENT, email.toLowerCase());
  } catch {
    // Not remembered: the user can still choose "I'm organising" on My Marriages.
  }
}

function takeOrganiserIntent(email: string): boolean {
  try {
    const saved = window.localStorage.getItem(ORGANISER_INTENT);
    if (saved && saved === email.toLowerCase()) {
      window.localStorage.removeItem(ORGANISER_INTENT);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

async function loadUser(profile: CognitoProfile): Promise<User> {
  let me = await api<{ userType: "organiser" | "attendant" | null }>("GET", "/me");
  if (me.userType !== "organiser" && takeOrganiserIntent(profile.email)) {
    me = await api("POST", "/me/organiser");
  }
  return { id: profile.id, name: profile.name, email: profile.email, phone: profile.phone, canOrganise: me.userType === "organiser" };
}

/** Reloads "My Marriages". */
export async function refreshMarriages(): Promise<void> {
  const res = await api<{ marriages: ApiMarriage[] }>("GET", "/marriages");
  set((s) => ({ ...s, marriages: res.marriages.map((m) => toMarriage(m, s.marriages.find((o) => o.id === m.marriageId))) }));
}

let initStarted = false;

/** Checks the Cognito session once in the browser and loads the user's marriages. */
export function initStore() {
  if (initStarted) return;
  initStarted = true;
  configureAuth();
  void (async () => {
    const profile = await currentProfile();
    if (!profile) {
      state = { ...EMPTY };
      emit();
      return;
    }
    try {
      const user = await loadUser(profile);
      state = { ...EMPTY, user };
      emit();
      await refreshMarriages();
    } catch {
      // Token expired or the API is unreachable: start signed out.
      state = { ...EMPTY };
      emit();
    }
  })();
}

/**
 * Loads one marriage with what the user may see: the organiser gets every family, person and relation;
 * a family head or member gets their own family (members read only).
 */
export async function loadMarriage(marriageId: string): Promise<void> {
  const res = await api<{ marriage: ApiMarriage; myFamily: { familyId: string; name: string } | null }>("GET", `/marriages/${marriageId}`);
  const role = res.marriage.role;

  let families: Family[] = [];
  let people: Person[] = [];
  let relations: Relation[] = [];
  if (role === "organiser") {
    const [fam, rel] = await Promise.all([
      api<{ families: ApiFamilyDetail[] }>("GET", `/marriages/${marriageId}/families`),
      api<{ relations: ApiRelation[] }>("GET", `/marriages/${marriageId}/relations`),
    ]);
    families = fam.families.map((f) => toFamily(marriageId, f));
    people = fam.families.flatMap((f) => f.people.map((p) => toPerson(f.familyId, p)));
    relations = rel.relations.map((r) => toRelation(marriageId, r));
  } else if (res.myFamily) {
    // Heads and members both read their own family; only the head (or organiser) can change it.
    const fam = await api<{ family: ApiFamilyDetail }>("GET", `/marriages/${marriageId}/families/${res.myFamily.familyId}`);
    families = [toFamily(marriageId, fam.family)];
    people = fam.family.people.map((p) => toPerson(fam.family.familyId, p));
  }

  const { plans, run } = await fetchPlans(marriageId);

  set((s) => {
    const old = s.marriages.find((m) => m.id === marriageId);
    const marriage = { ...toMarriage(res.marriage, old, res.myFamily), plans, planRun: run };
    const ids = new Set(s.families.filter((f) => f.marriageId === marriageId).map((f) => f.familyId));
    return {
      ...s,
      marriages: old ? s.marriages.map((m) => (m.id === marriageId ? marriage : m)) : [...s.marriages, marriage],
      loaded: s.loaded.includes(marriageId) ? s.loaded : [...s.loaded, marriageId],
      families: [...s.families.filter((f) => f.marriageId !== marriageId), ...families],
      people: [...s.people.filter((p) => !ids.has(p.familyId)), ...people],
      relations: [...s.relations.filter((r) => r.marriageId !== marriageId), ...relations],
    };
  });
}

/** Reloads a marriage after a change; errors are reported by the change itself. */
async function reload(marriageId: string) {
  try {
    await loadMarriage(marriageId);
  } catch {
    // The change itself succeeded; the next visit reloads.
  }
}

// ---------------------------------------------------------------- selectors

export function currentUser(s: AppState | null): User | null {
  return s?.user ?? null;
}

export interface Membership {
  role: Role;
  family: Family | null;
}

export function membership(s: AppState, marriage: Marriage, _userId?: string): Membership | null {
  if (marriage.role === "organiser") return { role: "organiser", family: null };
  const mine = marriage.myFamily;
  if (!mine) return { role: marriage.role, family: null };
  const loaded = s.families.find((f) => f.familyId === mine.familyId);
  // A member cannot read the family's details, so they get its name only.
  const family: Family = loaded ?? {
    familyId: mine.familyId,
    marriageId: marriage.id,
    name: mine.name,
    side: null,
    rsvp: "yes",
    joinCode: "",
    close: false,
    joined: true,
    headName: null,
    headPersonId: null,
    createdAt: marriage.createdAt,
    updatedAt: marriage.createdAt,
  };
  return { role: marriage.role, family };
}

export function familyPeople(s: AppState, familyId: string): Person[] {
  return s.people.filter((p) => p.familyId === familyId);
}

export interface FamilyCounts {
  people: number;
  elders: number;
  wheelchairs: number;
}

export function familyCounts(s: AppState, familyId: string): FamilyCounts {
  const ps = familyPeople(s, familyId);
  return {
    people: ps.length,
    elders: ps.filter((p) => p.elder).length,
    wheelchairs: ps.filter((p) => p.wheelchair).length,
  };
}

export function marriageFamilies(s: AppState, marriageId: string): Family[] {
  return s.families.filter((f) => f.marriageId === marriageId);
}

export interface MarriageStats {
  total: number;
  joined: number;
  coming: number;
  elders: number;
  wheelchairs: number;
  seatsNeeded: number;
  seatsShort: number;
}

export function marriageStats(s: AppState, marriageId: string): MarriageStats {
  const fams = marriageFamilies(s, marriageId);
  const yes = new Set(fams.filter((f) => f.rsvp === "yes").map((f) => f.familyId));
  const ps = s.people.filter((p) => yes.has(p.familyId));
  const need = seatsNeeded(ps);
  return {
    total: fams.length,
    joined: fams.filter((f) => f.joined).length,
    coming: ps.length,
    elders: ps.filter((p) => p.elder).length,
    wheelchairs: ps.filter((p) => p.wheelchair).length,
    seatsNeeded: need,
    seatsShort: Math.max(0, need - TOTAL_SEATS),
  };
}

export function latestPlan(m: Marriage): Plan | null {
  return m.plans[m.plans.length - 1] ?? null;
}

export function approvedPlan(m: Marriage): Plan | null {
  for (let i = m.plans.length - 1; i >= 0; i--) {
    const p = m.plans[i];
    if (p && p.status === "approved") return p;
  }
  return null;
}

export function changedFamilies(s: AppState, m: Marriage): Family[] {
  const plan = latestPlan(m);
  if (!plan) return [];
  return marriageFamilies(s, m.id).filter((f) => f.updatedAt > plan.createdAt);
}

export function headName(_s: AppState, f: Family): string | null {
  return f.headName;
}

// --------------------------------------------------------------------- auth

/** Same rules as the Cognito pool's password policy. */
export const PASSWORD_RULES: Array<{ id: string; label: string; test: (p: string) => boolean }> = [
  { id: "len", label: "At least 8 characters", test: (p) => p.length >= 8 },
  { id: "num", label: "A number", test: (p) => /\d/.test(p) },
  { id: "upper", label: "An upper-case letter", test: (p) => /[A-Z]/.test(p) },
  { id: "lower", label: "A lower-case letter", test: (p) => /[a-z]/.test(p) },
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function passwordErrors(password: string, confirm: string, errors: FieldErrors) {
  if (!PASSWORD_RULES.every((r) => r.test(password))) {
    errors["password"] = "Password does not meet all the rules below.";
  }
  if (confirm !== password) errors["confirm"] = "Passwords do not match.";
}

function authFail(err: unknown) {
  const { field, message } = authErrorMessage(err);
  return fail({ [field]: message });
}

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
  confirm: string;
  organiser: boolean;
}): Promise<Result> {
  const errors: FieldErrors = {};
  const email = input.email.trim().toLowerCase();
  if (!input.name.trim()) errors["name"] = "Enter your full name.";
  if (!EMAIL.test(email)) errors["email"] = "Enter a valid email address.";
  passwordErrors(input.password, input.confirm, errors);
  if (Object.keys(errors).length) return fail(errors);
  try {
    await cognitoSignUp({ name: input.name.trim(), email, password: input.password });
  } catch (err) {
    return authFail(err);
  }
  if (input.organiser) rememberOrganiserIntent(email);
  return { ok: true };
}

export async function verifyEmail(email: string, code: string): Promise<Result> {
  try {
    await cognitoConfirm(email.trim().toLowerCase(), code.trim());
    return { ok: true };
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    // Already confirmed (e.g. the link was opened twice): carry on to log in.
    if (name === "NotAuthorizedException") return { ok: true };
    const { message } = authErrorMessage(err);
    return fail({ code: message });
  }
}

export async function resendCode(email: string): Promise<Result> {
  try {
    await cognitoResend(email.trim().toLowerCase());
    return { ok: true };
  } catch (err) {
    return fail({ code: authErrorMessage(err).message });
  }
}

export async function login(email: string, password: string): Promise<Result<{ needsVerify: boolean }>> {
  const errors: FieldErrors = {};
  const e = email.trim().toLowerCase();
  if (!EMAIL.test(e)) errors["email"] = "Enter a valid email address.";
  if (!password) errors["password"] = "Enter your password.";
  if (Object.keys(errors).length) return fail(errors);
  try {
    const step = await cognitoSignIn(e, password);
    if (step === "verify") return { ok: true, needsVerify: true };
  } catch (err) {
    return authFail(err);
  }
  try {
    const profile = await currentProfile();
    if (!profile) return fail({ form: "Could not start your session. Try again." });
    const user = await loadUser(profile);
    state = { ...EMPTY, user };
    emit();
    await refreshMarriages();
    return { ok: true, needsVerify: false };
  } catch (err) {
    return apiFail(err);
  }
}

export async function logout() {
  try {
    await cognitoSignOut();
  } finally {
    state = { ...EMPTY };
    emit();
  }
}

export async function requestReset(email: string): Promise<Result> {
  const e = email.trim().toLowerCase();
  if (!EMAIL.test(e)) return fail({ email: "Enter a valid email address." });
  try {
    await cognitoRequestReset(e);
    return { ok: true };
  } catch (err) {
    const { message } = authErrorMessage(err);
    return fail({ email: message });
  }
}

export async function resetPassword(input: { email: string; code: string; password: string; confirm: string }): Promise<Result> {
  const errors: FieldErrors = {};
  if (!input.code.trim()) errors["code"] = "Enter the code from the email.";
  passwordErrors(input.password, input.confirm, errors);
  if (Object.keys(errors).length) return fail(errors);
  try {
    await cognitoConfirmReset(input.email.trim().toLowerCase(), input.code.trim(), input.password);
    return { ok: true };
  } catch (err) {
    return authFail(err);
  }
}

/** For accounts that joined as a guest first and now want to organise their own wedding. */
export async function becomeOrganiser(): Promise<Result> {
  try {
    await api("POST", "/me/organiser");
    set((s) => (s.user ? { ...s, user: { ...s.user, canOrganise: true } } : s));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

// ---------------------------------------------------------------- marriages

export async function createMarriage(input: { brideName: string; groomName: string; title: string; date: string }): Promise<Result<{ id: string }>> {
  const errors: FieldErrors = {};
  const bride = input.brideName.trim();
  const groom = input.groomName.trim();
  const title = input.title.trim();
  if (!bride) errors["brideName"] = "Enter the bride's name.";
  else if (bride.length > 80) errors["brideName"] = "Use 80 characters or fewer.";
  if (!groom) errors["groomName"] = "Enter the groom's name.";
  else if (groom.length > 80) errors["groomName"] = "Use 80 characters or fewer.";
  if (title.length > 120) errors["title"] = "Use 120 characters or fewer.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) errors["date"] = "Choose the wedding date.";
  if (Object.keys(errors).length) return fail(errors);
  try {
    const res = await api<{ marriage: ApiMarriage }>("POST", "/marriages", {
      brideName: bride,
      groomName: groom,
      date: input.date,
      ...(title ? { title } : {}),
    });
    set((s) => ({ ...s, marriages: [...s.marriages, toMarriage(res.marriage, undefined, null)] }));
    return { ok: true, id: res.marriage.marriageId };
  } catch (err) {
    return apiFail(err);
  }
}

// ----------------------------------------------------------------- families

export async function addFamily(marriageId: string, input: { name: string; side: Side; close?: boolean }): Promise<Result<{ family: Family }>> {
  const name = input.name.trim();
  if (!name) return fail({ name: "Enter the family name." });
  if (name.length > 80) return fail({ name: "Use 80 characters or fewer." });
  const dup = state?.families.some((f) => f.marriageId === marriageId && f.name.toLowerCase() === name.toLowerCase());
  if (dup) return fail({ name: "A family with this name already exists in this marriage." });
  try {
    const res = await api<{ family: ApiFamily }>("POST", `/marriages/${marriageId}/families`, { name, side: input.side });
    let family = toFamily(marriageId, res.family);
    if (input.close) {
      const upd = await api<{ family: ApiFamily }>("PUT", `/marriages/${marriageId}/families/${family.familyId}`, { close: true });
      family = toFamily(marriageId, upd.family);
    }
    set((s) => ({ ...s, families: [...s.families, family] }));
    return { ok: true, family };
  } catch (err) {
    return apiFail(err);
  }
}

export async function updateFamily(familyId: string, patch: { name?: string; side?: Side; rsvp?: Rsvp; close?: boolean }): Promise<Result> {
  if (patch.name !== undefined && !patch.name.trim()) return fail({ name: "Enter the family name." });
  const family = state?.families.find((f) => f.familyId === familyId);
  if (!family) return fail({ form: "This family no longer exists." });
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body["name"] = patch.name.trim();
  if (patch.side !== undefined) body["side"] = patch.side;
  if (patch.rsvp !== undefined && patch.rsvp !== null) body["rsvp"] = patch.rsvp;
  if (patch.close !== undefined) body["close"] = patch.close;
  if (Object.keys(body).length === 0) return { ok: true };
  // Show the change at once; the server's answer replaces it.
  set((s) => ({ ...s, families: s.families.map((f) => (f.familyId === familyId ? { ...f, ...patch } : f)) }));
  try {
    const res = await api<{ family: ApiFamily }>("PUT", `/marriages/${family.marriageId}/families/${familyId}`, body);
    set((s) => ({
      ...s,
      families: s.families.map((f) => (f.familyId === familyId ? { ...toFamily(family.marriageId, res.family), headName: f.headName, headPersonId: f.headPersonId, close: res.family.close ?? f.close } : f)),
    }));
    return { ok: true };
  } catch (err) {
    set((s) => ({ ...s, families: s.families.map((f) => (f.familyId === familyId ? family : f)) }));
    return apiFail(err);
  }
}

export async function deleteFamily(familyId: string): Promise<Result> {
  const family = state?.families.find((f) => f.familyId === familyId);
  if (!family) return { ok: true };
  try {
    await api("DELETE", `/marriages/${family.marriageId}/families/${familyId}`);
    set((s) => ({
      ...s,
      families: s.families.filter((f) => f.familyId !== familyId),
      people: s.people.filter((p) => p.familyId !== familyId),
      relations: s.relations.filter((r) => r.a !== familyId && r.b !== familyId),
    }));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

export type JoinOutcome = "head" | "member" | "already" | "invalid";

export interface Invite {
  marriage: { id: string; title: string; date: string };
  family: { familyId: string; name: string; joined: boolean };
}

/** Public: what a join link is for, shown before the guest signs in. Null when the link is not valid. */
export async function findInvite(code: string): Promise<Invite | null> {
  try {
    const res = await api<ApiJoinPreview>("GET", `/join/${encodeURIComponent(code)}`, undefined, { auth: false });
    return { marriage: { id: res.marriage.marriageId, title: res.marriage.title, date: res.marriage.date }, family: res.family };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export async function joinFamily(code: string): Promise<{ outcome: JoinOutcome; marriageId?: string; error?: string }> {
  const user = state?.user;
  if (!user) return { outcome: "invalid" };
  try {
    const res = await api<{ marriageId: string; family: { familyId: string; name: string }; role: "head" | "member" }>(
      "POST",
      `/join/${encodeURIComponent(code)}`,
      { name: user.name || user.email },
    );
    await refreshMarriages();
    return { outcome: res.role, marriageId: res.marriageId };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return { outcome: "invalid" };
    if (err instanceof ApiError && err.status === 409) return { outcome: "already", error: err.message };
    return { outcome: "invalid", error: (err as Error).message };
  }
}

// ------------------------------------------------------------------- people

export interface PersonInput {
  name: string;
  elder: boolean;
  wheelchair: boolean;
}

function familyOf(familyId: string): Family | undefined {
  return state?.families.find((f) => f.familyId === familyId);
}

export async function addPerson(familyId: string, input: PersonInput): Promise<Result> {
  const name = input.name.trim();
  if (!name) return fail({ name: "Enter the person's name." });
  if (name.length > 80) return fail({ name: "Use 80 characters or fewer." });
  const family = familyOf(familyId);
  if (!family) return fail({ form: "This family no longer exists." });
  try {
    await api("POST", `/marriages/${family.marriageId}/families/${familyId}/people`, { name, elder: input.elder, wheelchair: input.wheelchair });
    await reload(family.marriageId);
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

export async function updatePerson(personId: string, input: PersonInput): Promise<Result> {
  const name = input.name.trim();
  if (!name) return fail({ name: "Enter the person's name." });
  if (name.length > 80) return fail({ name: "Use 80 characters or fewer." });
  const person = state?.people.find((p) => p.personId === personId);
  const family = person && familyOf(person.familyId);
  if (!person || !family) return fail({ form: "This person no longer exists." });
  try {
    await api("PUT", `/marriages/${family.marriageId}/families/${family.familyId}/people/${personId}`, { name, elder: input.elder, wheelchair: input.wheelchair });
    await reload(family.marriageId);
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

export async function removePerson(personId: string): Promise<Result> {
  const person = state?.people.find((p) => p.personId === personId);
  const family = person && familyOf(person.familyId);
  if (!person || !family) return fail({ form: "This person no longer exists." });
  if (person.personId === family.headPersonId) return fail({ form: "The family head cannot be removed." });
  try {
    await api("DELETE", `/marriages/${family.marriageId}/families/${family.familyId}/people/${personId}`);
    await reload(family.marriageId);
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

export interface WizardMember extends PersonInput {
  personId: string | null;
}

/** Save the head's step-by-step form: the RSVP, then each member added, changed or removed. */
export async function saveFamilyDetails(familyId: string, input: { rsvp: "yes" | "no"; members: WizardMember[] }): Promise<Result> {
  const errors: FieldErrors = {};
  if (input.rsvp === "yes") {
    input.members.forEach((m, i) => {
      if (!m.name.trim()) errors[`member-${i}`] = "Enter this person's name.";
    });
  }
  if (Object.keys(errors).length) return fail(errors);
  const family = familyOf(familyId);
  if (!family) return fail({ form: "This family no longer exists." });
  const base = `/marriages/${family.marriageId}/families/${familyId}`;
  try {
    await api("PUT", base, { rsvp: input.rsvp });
    if (input.rsvp === "yes") {
      const existing = familyPeople(state as AppState, familyId);
      const keep = new Set(input.members.map((m) => m.personId).filter(Boolean));
      for (const p of existing) {
        if (!keep.has(p.personId) && p.personId !== family.headPersonId) await api("DELETE", `${base}/people/${p.personId}`);
      }
      for (const m of input.members) {
        const body = { name: m.name.trim(), elder: m.elder, wheelchair: m.wheelchair };
        if (m.personId) await api("PUT", `${base}/people/${m.personId}`, body);
        else await api("POST", `${base}/people`, body);
      }
    }
    try {
      window.localStorage.setItem(`mandap-family-saved:${familyId}`, "1");
    } catch {
      // ignore
    }
    await reload(family.marriageId);
    return { ok: true };
  } catch (err) {
    await reload(family.marriageId);
    return apiFail(err);
  }
}

/** Whether the head has finished the step-by-step form once (on this browser, or by adding members). */
export function familyDetailsSaved(s: AppState, family: Family): boolean {
  try {
    if (window.localStorage.getItem(`mandap-family-saved:${family.familyId}`)) return true;
  } catch {
    // ignore
  }
  return family.rsvp === "no" || familyPeople(s, family.familyId).length > 1;
}

// ---------------------------------------------------------------- relations

export function findRelation(s: AppState, a: string, b: string) {
  return s.relations.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
}

export async function putRelation(marriageId: string, input: { a: string; b: string; type: RelationType; note: string }): Promise<Result> {
  const errors: FieldErrors = {};
  if (!input.a) errors["a"] = "Choose the first family.";
  if (!input.b) errors["b"] = "Choose the second family.";
  if (input.a && input.a === input.b) errors["b"] = "Choose a different family from Family A.";
  if (input.note.length > 200) errors["note"] = "Use 200 characters or fewer.";
  if (Object.keys(errors).length) return fail(errors);
  const note = input.note.trim();
  try {
    const res = await api<{ relation: ApiRelation }>("PUT", `/marriages/${marriageId}/relations/${input.a}/${input.b}`, {
      type: input.type,
      ...(note ? { note } : {}),
    });
    const rel = toRelation(marriageId, res.relation);
    set((s) => ({
      ...s,
      relations: [...s.relations.filter((r) => !(r.marriageId === marriageId && ((r.a === rel.a && r.b === rel.b) || (r.a === rel.b && r.b === rel.a)))), rel],
    }));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

export async function removeRelation(a: string, b: string): Promise<Result> {
  const rel = state && findRelation(state, a, b);
  if (!rel) return { ok: true };
  try {
    await api("DELETE", `/marriages/${rel.marriageId}/relations/${a}/${b}`);
    set((s) => ({ ...s, relations: s.relations.filter((r) => r !== rel) }));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

// -------------------------------------------------------------------- plans

interface ApiPlans {
  plans: Plan[];
  run: PlanRun | null;
}

const POLL_MS = 2000;

function fetchPlans(marriageId: string): Promise<ApiPlans> {
  return api<ApiPlans>("GET", `/marriages/${marriageId}/plans`);
}

function setPlans(marriageId: string, { plans, run }: ApiPlans) {
  set((s) => ({ ...s, marriages: s.marriages.map((m) => (m.id === marriageId ? { ...m, plans, planRun: run } : m)) }));
}

/** Starts the solver on the server; `planRun` is "running" until waitForPlan sees the result. */
export async function generatePlan(marriageId: string, mode: "adjust" | "fresh"): Promise<Result> {
  try {
    const { run } = await api<{ run: PlanRun }>("POST", `/marriages/${marriageId}/plans`, { mode });
    set((s) => ({ ...s, marriages: s.marriages.map((m) => (m.id === marriageId ? { ...m, planRun: run } : m)) }));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

/** Asks the server until the running plan is ready or has failed. Returns null when stopped through the signal. */
export async function waitForPlan(marriageId: string, signal: AbortSignal): Promise<PlanRun | null> {
  while (!signal.aborted) {
    await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
    if (signal.aborted) break;
    let res: ApiPlans;
    try {
      res = await fetchPlans(marriageId);
    } catch (err) {
      // A dropped connection does not stop the solver, so keep asking.
      if (err instanceof ApiError && err.code === "NETWORK") continue;
      throw err;
    }
    if (res.run?.status === "running") continue;
    if (signal.aborted) break;
    setPlans(marriageId, res);
    return res.run;
  }
  return null;
}

/** Organiser locks or unlocks the seating. While locked, heads cannot change who is coming. */
export async function setSeatingLocked(marriageId: string, locked: boolean): Promise<Result> {
  try {
    const res = await api<{ marriage: ApiMarriage }>("PUT", `/marriages/${marriageId}/lock`, { locked });
    set((s) => ({ ...s, marriages: s.marriages.map((m) => (m.id === marriageId ? { ...m, seatingLocked: res.marriage.seatingLocked } : m)) }));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

/** Makes the draft on screen visible to the families. */
export async function approvePlan(marriageId: string, plan: Plan): Promise<Result> {
  try {
    await api("POST", `/marriages/${marriageId}/plans/${plan.version}/approve`, { createdAt: plan.createdAt });
    setPlans(marriageId, await fetchPlans(marriageId));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}

/** Throws away the current draft and goes back to the last approved plan. */
export async function undoDraft(marriageId: string, plan: Plan): Promise<Result> {
  try {
    await api("DELETE", `/marriages/${marriageId}/plans/${plan.version}`);
    setPlans(marriageId, await fetchPlans(marriageId));
    return { ok: true };
  } catch (err) {
    return apiFail(err);
  }
}
