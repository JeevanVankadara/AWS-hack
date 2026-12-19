import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getUserId } from '../../lib/auth';
import { ddb, keys, tableName } from '../../lib/db';
import { json, withErrors } from '../../lib/response';
import type { AuthedEvent } from '../../lib/types';

/**
 * POST /me/organiser — turns the signed-in account into an organiser account, so it can create marriages.
 * The website calls it once, after a person who signed up as an organiser logs in for the first time.
 * Safe to repeat. Joining a family later does not change it back (join only creates a missing profile).
 */
export const handler = withErrors(async (event: AuthedEvent) => {
  const userId = getUserId(event);
  const now = new Date().toISOString();
  await ddb.send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: keys.userPk(userId), SK: keys.profileSk },
      UpdateExpression:
        'SET #entity = :entity, #userId = :userId, #userType = :organiser, #updatedAt = :now, #createdAt = if_not_exists(#createdAt, :now)',
      ExpressionAttributeNames: {
        '#entity': 'entity',
        '#userId': 'userId',
        '#userType': 'userType',
        '#updatedAt': 'updatedAt',
        '#createdAt': 'createdAt',
      },
      ExpressionAttributeValues: { ':entity': 'User', ':userId': userId, ':organiser': 'organiser', ':now': now },
    }),
  );
  return json(200, { userId, userType: 'organiser' });
});
