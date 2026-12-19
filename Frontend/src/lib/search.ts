export interface AuthSearch {
  next?: string;
  email?: string;
  verified?: boolean;
}

/** Search params shared by sign up, verify, log in and reset password. */
export function parseAuthSearch(search: Record<string, unknown>): AuthSearch {
  const out: AuthSearch = {};
  const next = search["next"];
  const email = search["email"];
  const verified = search["verified"];
  if (typeof next === "string" && next.startsWith("/") && !next.startsWith("//")) out.next = next;
  if (typeof email === "string" && email) out.email = email;
  if (verified === true || verified === "true" || verified === 1) out.verified = true;
  return out;
}
