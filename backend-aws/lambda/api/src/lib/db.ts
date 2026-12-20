import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  type QueryCommandInput,
} from '@aws-sdk/lib-dynamodb';

/** Shared client, created once per Lambda container. */
export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

export function tableName(): string {
  const name = process.env.TABLE_NAME;
  if (!name) throw new Error('TABLE_NAME environment variable is not set');
  return name;
}

/** The one secondary index. It is shared ("overloaded") by memberships and families. */
export const GSI1 = 'GSI1';

/**
 * Single-table key layout. Everything about one marriage shares PK = MARRIAGE#<id>,
 * so one query reads the whole marriage (the seating solver needs that).
 *
 *   Marriage   MARRIAGE#<id>  META
 *   Member     MARRIAGE#<id>  MEMBER#<userId>                 GSI1: USER#<userId> / MARRIAGE#<id>
 *   Family     MARRIAGE#<id>  FAMILY#<familyId>               GSI1: JOIN#<code>   / FAMILY
 *   Person     MARRIAGE#<id>  PERSON#<familyId>#<personId>
 *   Relation   MARRIAGE#<id>  REL#<familyA>#<familyB>          familyA < familyB (one item per pair)
 *   Plan       MARRIAGE#<id>  PLAN#<version, 6 digits>         a seating plan, draft or approved
 *   Plan run   MARRIAGE#<id>  PLANRUN                          the latest run of the solver
 *   Profile    USER#<userId>  PROFILE
 */
export const keys = {
  userPk: (userId: string) => `USER#${userId}`,
  profileSk: 'PROFILE',
  marriagePk: (marriageId: string) => `MARRIAGE#${marriageId}`,
  metaSk: 'META',
  memberSk: (userId: string) => `MEMBER#${userId}`,
  familySk: (familyId: string) => `FAMILY#${familyId}`,
  personSk: (familyId: string, personId: string) => `PERSON#${familyId}#${personId}`,
  personPrefix: (familyId: string) => `PERSON#${familyId}#`,
  /** Pass the ids already sorted (see relationPair). */
  relationSk: (familyA: string, familyB: string) => `REL#${familyA}#${familyB}`,
  relationPrefix: 'REL#',
  familyPrefix: 'FAMILY#',
  /** Padded so that plans sort by version. */
  planSk: (version: number) => `PLAN#${String(version).padStart(6, '0')}`,
  planPrefix: 'PLAN#',
  planRunSk: 'PLANRUN',
  /** GSI1 sort key on membership items. */
  marriageGsiSk: (marriageId: string) => `MARRIAGE#${marriageId}`,
  marriagePrefix: 'MARRIAGE#',
  /** GSI1 partition key on family items. */
  joinGsi: (code: string) => `JOIN#${code}`,
  joinPrefix: 'JOIN#',
};

export interface ItemKey {
  PK: string;
  SK: string;
}

export async function getItem<T>(key: ItemKey): Promise<T | undefined> {
  const res = await ddb.send(new GetCommand({ TableName: tableName(), Key: key }));
  return res.Item as T | undefined;
}

/** Runs a query and follows every page. */
export async function queryAll<T>(input: Omit<QueryCommandInput, 'TableName'>): Promise<T[]> {
  const items: T[] = [];
  let startKey: QueryCommandInput['ExclusiveStartKey'];
  do {
    const page = await ddb.send(new QueryCommand({ ...input, TableName: tableName(), ExclusiveStartKey: startKey }));
    items.push(...((page.Items ?? []) as T[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);
  return items;
}

/** Reads many items by key (100 per request), retrying any DynamoDB leaves unprocessed. */
export async function batchGetAll<T>(keyList: ItemKey[]): Promise<T[]> {
  const unique = [...new Map(keyList.map((k) => [`${k.PK}|${k.SK}`, k])).values()];
  const table = tableName();
  const items: T[] = [];
  for (let i = 0; i < unique.length; i += 100) {
    let pending: ItemKey[] = unique.slice(i, i + 100);
    for (let attempt = 0; pending.length > 0; attempt++) {
      if (attempt === 5) throw new Error('DynamoDB kept items unprocessed');
      const res = await ddb.send(new BatchGetCommand({ RequestItems: { [table]: { Keys: pending } } }));
      items.push(...((res.Responses?.[table] ?? []) as T[]));
      pending = (res.UnprocessedKeys?.[table]?.Keys ?? []) as ItemKey[];
    }
  }
  return items;
}

/** True when a write was refused because its condition did not hold. */
export function isConditionFailure(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name;
  return name === 'ConditionalCheckFailedException' || name === 'TransactionCanceledException';
}
