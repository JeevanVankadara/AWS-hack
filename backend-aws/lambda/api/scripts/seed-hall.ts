/**
 * Writes backend-aws/hall/hall-layout.json to DynamoDB, replacing the stored hall.
 *
 *   npm run seed:hall -- --table <TableName output of the stack>
 *
 * Uses the normal AWS credentials chain, so set AWS_PROFILE and AWS_REGION first.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { hallKeys, toHallItems, validateHallLayout, type HallLayout } from '../src/lib/hall';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function writeAll(ddb: DynamoDBDocumentClient, table: string, requests: Record<string, unknown>[]) {
  for (let i = 0; i < requests.length; i += 25) {
    let pending = requests.slice(i, i + 25);
    for (let attempt = 0; pending.length > 0; attempt++) {
      if (attempt === 5) throw new Error('DynamoDB kept writes unprocessed');
      const res = await ddb.send(new BatchWriteCommand({ RequestItems: { [table]: pending } }));
      pending = (res.UnprocessedItems?.[table] ?? []) as Record<string, unknown>[];
      if (pending.length > 0) await new Promise((r) => setTimeout(r, 200 * 2 ** attempt));
    }
  }
}

async function main() {
  const table = arg('table') ?? process.env.TABLE_NAME;
  if (!table) throw new Error('Pass --table <TableName> (the TableName output of the stack)');
  const file = resolve(arg('file') ?? '../../hall/hall-layout.json');

  const layout = JSON.parse(readFileSync(file, 'utf8')) as HallLayout;
  const problems = validateHallLayout(layout);
  if (problems.length > 0) throw new Error(`The layout has problems:\n- ${problems.join('\n- ')}`);

  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
  const items = toHallItems(layout);
  const wanted = new Set(items.map((i) => i.SK));

  // Remove tables that are no longer in the file, so the stored hall matches it exactly.
  const old: { PK: string; SK: string }[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const page = await ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': hallKeys.pk(layout.hallId) },
      ProjectionExpression: 'PK, SK',
      ExclusiveStartKey: startKey,
    }));
    old.push(...((page.Items ?? []) as { PK: string; SK: string }[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);
  const stale = old.filter((o) => !wanted.has(o.SK));

  await writeAll(ddb, table, [
    ...items.map((Item) => ({ PutRequest: { Item } })),
    ...stale.map((Key) => ({ DeleteRequest: { Key: { PK: Key.PK, SK: Key.SK } } })),
  ]);

  const seats = layout.tables.reduce((n, t) => n + t.capacity, 0);
  console.log(`Stored hall "${layout.hallId}" in ${table}: ${layout.tables.length} tables, ${seats} seats` +
    (stale.length ? `, removed ${stale.length} old item(s)` : ''));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
