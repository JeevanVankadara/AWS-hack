import type { ApiResult } from './types';

/** An error that should be sent to the client with a specific status. */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, string>,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string, details?: Record<string, string>) =>
  new HttpError(400, 'BAD_REQUEST', message, details);

export const unauthorized = () => new HttpError(401, 'UNAUTHORIZED', 'Not signed in');

export const forbidden = (message: string) => new HttpError(403, 'FORBIDDEN', message);

export const notFound = (message: string) => new HttpError(404, 'NOT_FOUND', message);

export const conflict = (message: string) => new HttpError(409, 'CONFLICT', message);

/** The organiser has locked the seating, so a family cannot change its headcount. */
export const seatingLocked = () =>
  new HttpError(409, 'SEATING_LOCKED', 'The organiser has locked the seating. Ask them to make this change.');

/** Reply with no body, e.g. after a delete. */
export const noContent = (): ApiResult => ({ statusCode: 204 });

/** Reads a path parameter such as {marriageId}. API Gateway only calls us when it is present. */
export function pathParam(event: { pathParameters?: Record<string, string | undefined> }, name: string): string {
  const value = event.pathParameters?.[name];
  if (!value) throw notFound('Not found');
  return value;
}

export function json(statusCode: number, body: unknown): ApiResult {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/** Turns any thrown value into a JSON error reply. Unknown errors become 500 and are logged. */
export function errorResponse(err: unknown): ApiResult {
  if (err instanceof HttpError) {
    return json(err.statusCode, {
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  }
  console.error('Unhandled error', err);
  return json(500, { error: { code: 'INTERNAL', message: 'Something went wrong' } });
}

/** Wraps a handler so every error becomes a proper JSON reply. */
export function withErrors<E>(fn: (event: E) => Promise<ApiResult>) {
  return async (event: E): Promise<ApiResult> => {
    try {
      return await fn(event);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** Parses a JSON object body (handles base64 bodies from API Gateway). */
export function parseJsonBody(event: { body?: string; isBase64Encoded?: boolean }): Record<string, unknown> {
  if (!event.body) throw badRequest('Request body is required');
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw badRequest('Request body must be valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw badRequest('Request body must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}
