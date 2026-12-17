import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';

/** Event shape for HTTP API routes protected by the Cognito JWT authorizer. */
export type AuthedEvent = APIGatewayProxyEventV2WithJWTAuthorizer;
export type ApiResult = APIGatewayProxyStructuredResultV2;

/** A marriage (wedding event) as returned by the API. */
export interface Marriage {
  marriageId: string;
  title: string;
  brideName: string;
  groomName: string;
  /** Wedding date, YYYY-MM-DD. */
  date: string;
  venue: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Body accepted by POST /marriages. */
export interface CreateMarriageInput {
  title: string;
  brideName: string;
  groomName: string;
  date: string;
  venue: string | null;
}

/** A marriage as stored in DynamoDB (API fields plus keys). */
export interface MarriageItem extends Marriage {
  PK: string;
  SK: string;
  entity: 'Marriage';
  ownerId: string;
}
