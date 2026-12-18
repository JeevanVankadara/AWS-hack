import { badRequest } from './response';

export type Body = Record<string, unknown>;

/** Collects every field problem so a form can show them all at once. */
export class FieldErrors {
  private readonly errors: Record<string, string> = {};

  add(field: string, message: string): void {
    this.errors[field] = message;
  }

  throwIfAny(message: string): void {
    if (Object.keys(this.errors).length > 0) throw badRequest(message, this.errors);
  }
}

/** Reads a trimmed text field. Returns null when it is missing or invalid (and records why). */
export function readText(
  body: Body,
  field: string,
  opts: { max: number; required?: boolean },
  errors: FieldErrors,
): string | null {
  const v = body[field];
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
    if (opts.required) errors.add(field, 'Required');
    return null;
  }
  if (typeof v !== 'string') {
    errors.add(field, 'Must be text');
    return null;
  }
  const t = v.trim();
  if (t.length > opts.max) {
    errors.add(field, `Must be at most ${opts.max} characters`);
    return null;
  }
  return t;
}

/** Reads a true/false field. Returns undefined when it is missing. */
export function readBool(body: Body, field: string, errors: FieldErrors): boolean | undefined {
  const v = body[field];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') {
    errors.add(field, 'Must be true or false');
    return undefined;
  }
  return v;
}
