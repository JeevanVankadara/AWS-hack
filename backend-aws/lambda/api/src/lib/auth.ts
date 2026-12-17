import { unauthorized } from './response';
import type { AuthedEvent } from './types';

/**
 * Returns the Cognito user ID (`sub`) from a token API Gateway has already verified.
 * The JWT authorizer rejects bad tokens before the Lambda runs; this only reads the claim.
 */
export function getUserId(event: AuthedEvent): string {
  const sub = event.requestContext?.authorizer?.jwt?.claims?.sub;
  if (typeof sub !== 'string' || sub.length === 0) throw unauthorized();
  return sub;
}
