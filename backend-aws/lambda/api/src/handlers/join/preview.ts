import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, getItem, GSI1, keys, tableName } from '../../lib/db';
import { json, notFound, pathParam, withErrors } from '../../lib/response';
import type { FamilyItem, MarriageItem } from '../../lib/types';

/**
 * GET /join/{code} — public (no sign-in), so the invite page can say
 * "Join the Sharma family for Priya & Arjun's wedding" before the guest logs in.
 * Returns only the marriage title and date and the family name: nothing private.
 */
export const handler = withErrors(async (event: APIGatewayProxyEventV2) => {
  const code = pathParam(event, 'code');
  const found = await ddb.send(
    new QueryCommand({
      TableName: tableName(),
      IndexName: GSI1,
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: { ':pk': keys.joinGsi(code) },
    }),
  );
  const family = found.Items?.[0] as FamilyItem | undefined;
  if (!family || family.entity !== 'Family') throw notFound('This join link is not valid');

  const marriage = await getItem<MarriageItem>({ PK: keys.marriagePk(family.marriageId), SK: keys.metaSk });
  if (!marriage) throw notFound('This join link is not valid');

  return json(200, {
    marriage: { marriageId: marriage.marriageId, title: marriage.title, date: marriage.date },
    family: { familyId: family.familyId, name: family.name, joined: Boolean(family.headUserId) },
  });
});
