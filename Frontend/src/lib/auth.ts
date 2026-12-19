import { Amplify } from "aws-amplify";
import {
  confirmResetPassword,
  confirmSignUp,
  fetchUserAttributes,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from "aws-amplify/auth";

/**
 * Cognito sign-up / log-in for the browser (SRP, so the password never leaves the browser in plain text).
 * Values come from the backend stack outputs, set in .env.local.
 */
let configured = false;
export function configureAuth() {
  if (configured) return;
  configured = true;
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: import.meta.env["VITE_COGNITO_USER_POOL_ID"] as string,
        userPoolClientId: import.meta.env["VITE_COGNITO_CLIENT_ID"] as string,
        loginWith: { email: true },
      },
    },
  });
}

export interface CognitoProfile {
  id: string;
  email: string;
  name: string;
  phone: string;
}

/** The signed-in user, or null. */
export async function currentProfile(): Promise<CognitoProfile | null> {
  try {
    const u = await getCurrentUser();
    const attrs = await fetchUserAttributes();
    return {
      id: u.userId,
      email: attrs.email ?? u.signInDetails?.loginId ?? "",
      name: attrs.name ?? attrs.email ?? "",
      phone: attrs.phone_number ?? "",
    };
  } catch {
    return null;
  }
}

/** Turns Cognito's error into a sentence for the form, keyed by field. */
export function authErrorMessage(err: unknown): { field: string; message: string } {
  const name = (err as { name?: string } | null)?.name ?? "";
  const msg = (err as { message?: string } | null)?.message ?? "Something went wrong. Please try again.";
  switch (name) {
    case "UsernameExistsException":
      return { field: "email", message: "An account with this email already exists. Log in instead." };
    case "InvalidPasswordException":
      return { field: "password", message: msg.replace(/^Password did not conform with policy: /, "") };
    case "CodeMismatchException":
      return { field: "code", message: "That code is not correct. Check it and try again." };
    case "ExpiredCodeException":
      return { field: "code", message: "That code has expired. Ask for a new one." };
    case "NotAuthorizedException":
      return { field: "form", message: "Incorrect email or password." };
    case "UserNotFoundException":
      return { field: "form", message: "Incorrect email or password." };
    case "LimitExceededException":
    case "TooManyRequestsException":
      return { field: "form", message: "Too many attempts. Wait a few minutes and try again." };
    case "InvalidParameterException":
      return { field: "form", message: msg };
    default:
      return { field: "form", message: msg };
  }
}

export async function cognitoSignUp(input: { name: string; email: string; password: string }) {
  await signUp({
    username: input.email,
    password: input.password,
    options: { userAttributes: { email: input.email, name: input.name } },
  });
}

export async function cognitoConfirm(email: string, code: string) {
  await confirmSignUp({ username: email, confirmationCode: code });
}

export async function cognitoResend(email: string) {
  await resendSignUpCode({ username: email });
}

/** Returns "done", or "verify" when the account still needs its email code. */
export async function cognitoSignIn(email: string, password: string): Promise<"done" | "verify"> {
  // A stale session from another account would make signIn fail; clear it first.
  try {
    await getCurrentUser();
    await signOut();
  } catch {
    // Nobody signed in.
  }
  const res = await signIn({ username: email, password });
  if (res.isSignedIn) return "done";
  if (res.nextStep.signInStep === "CONFIRM_SIGN_UP") return "verify";
  throw new Error(`Unsupported sign-in step: ${res.nextStep.signInStep}`);
}

export async function cognitoSignOut() {
  await signOut();
}

export async function cognitoRequestReset(email: string) {
  await resetPassword({ username: email });
}

export async function cognitoConfirmReset(email: string, code: string, password: string) {
  await confirmResetPassword({ username: email, confirmationCode: code, newPassword: password });
}
