import { fetchAuthSession } from "aws-amplify/auth";

import type { FieldErrors } from "./types";

/** The deployed HTTP API (stack output ApiUrl). Set VITE_API_URL in .env.local. */
export const API_URL = (import.meta.env["VITE_API_URL"] as string | undefined)?.replace(/\/$/, "") ?? "";

/** An error reply from the API: { error: { code, message, details? } }. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Field errors for a form: the API's per-field details, plus the message under "form". */
  toFieldErrors(): FieldErrors {
    return { ...this.details, ...(Object.keys(this.details).length ? {} : { form: this.message }) };
  }
}

async function idToken(): Promise<string | null> {
  try {
    const session = await fetchAuthSession();
    return session.tokens?.idToken?.toString() ?? null;
  } catch {
    return null;
  }
}

/**
 * Calls the API with the signed-in user's Cognito ID token.
 * Pass auth: false for public routes (the join-link preview).
 */
export async function api<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  opts: { auth?: boolean } = {},
): Promise<T> {
  if (!API_URL) throw new ApiError(0, "CONFIG", "The API address is not set (VITE_API_URL).");
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (opts.auth !== false) {
    const token = await idToken();
    if (!token) throw new ApiError(401, "UNAUTHORIZED", "Please log in again.");
    headers["authorization"] = token;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; details?: Record<string, string> } } | null)?.error;
    const message = err?.message ?? (res.status === 401 ? "Please log in again." : `Request failed (${res.status})`);
    throw new ApiError(res.status, err?.code ?? "HTTP", message, err?.details ?? {});
  }
  return data as T;
}

// ------------------------------------------------------------ API shapes

export interface ApiMarriage {
  marriageId: string;
  title: string;
  brideName: string;
  groomName: string;
  date: string;
  status: string;
  /** Once true, family heads cannot change who is coming; only the organiser can. */
  seatingLocked: boolean;
  createdAt: string;
  updatedAt: string;
  role: "organiser" | "head" | "member";
}

export interface ApiFamily {
  familyId: string;
  name: string;
  side: "bride" | "groom" | null;
  rsvp: "yes" | "no";
  joined: boolean;
  joinCode: string;
  close?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApiPerson {
  personId: string;
  name: string;
  elder: boolean;
  wheelchair: boolean;
  hasAccount: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApiFamilyDetail extends ApiFamily {
  head: { personId: string; name: string } | null;
  people: ApiPerson[];
}

export interface ApiRelation {
  type: "dislike" | "together";
  familyA: { familyId: string; name: string };
  familyB: { familyId: string; name: string };
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiJoinPreview {
  marriage: { marriageId: string; title: string; date: string };
  family: { familyId: string; name: string; joined: boolean };
}
