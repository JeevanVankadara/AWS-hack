import { queryAll } from '../../lib/db';
import { fromHallItems, HALL_ID, hallKeys, type HallMetaItem, type HallTableItem } from '../../lib/hall';
import { json, notFound, withErrors } from '../../lib/response';
import type { AuthedEvent } from '../../lib/types';

/** GET /hall — the hall layout (stage, windows, doors, 40 tables and their seats). Any signed-in user. */
export const handler = withErrors(async (_event: AuthedEvent) => {
  const items = await queryAll<HallMetaItem | HallTableItem>({
    KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': hallKeys.pk(HALL_ID) },
  });
  const hall = fromHallItems(items);
  if (!hall) throw notFound('The hall layout has not been stored yet');
  return json(200, { hall });
});
