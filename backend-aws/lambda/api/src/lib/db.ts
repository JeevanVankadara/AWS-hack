import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

/** Shared client, created once per Lambda container. */
export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

export function tableName(): string {
  const name = process.env.TABLE_NAME;
  if (!name) throw new Error('TABLE_NAME environment variable is not set');
  return name;
}

/**
 * Single-table key layout.
 *   Marriage:  PK = USER#<ownerId>   SK = MARRIAGE#<marriageId>
 * Keying marriages under the owner means a user can only ever read their own.
 */
export const keys = {
  userPk: (userId: string) => `USER#${userId}`,
  marriageSk: (marriageId: string) => `MARRIAGE#${marriageId}`,
  marriagePrefix: 'MARRIAGE#',
};
