import { getUserId } from '../../lib/auth';
import { getItem, keys } from '../../lib/db';
import { json, withErrors } from '../../lib/response';
import type { AuthedEvent, ProfileItem } from '../../lib/types';

/**
 * GET /me — the signed-in user's account type.
 * userType is "organiser", "attendant", or null when the user has no profile yet (new sign-up).
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const profile = await getItem<ProfileItem>({ PK: keys.userPk(userId), SK: keys.profileSk });
  return json(200, { userId, userType: profile?.userType ?? null });
});
