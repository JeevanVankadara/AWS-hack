import type { AuthedEvent } from '../src/lib/types';

/** Builds a minimal HTTP API v2 event as API Gateway sends it after the JWT authorizer passes. */
export function makeEvent(
  opts: { sub?: string | null; body?: unknown; rawBody?: string; base64?: boolean; params?: Record<string, string> } = {},
): AuthedEvent {
  const { sub = 'user-123', body, rawBody, base64 = false, params } = opts;
  let payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
  if (payload !== undefined && base64) payload = Buffer.from(payload, 'utf8').toString('base64');

  return {
    version: '2.0',
    routeKey: 'ANY /marriages',
    rawPath: '/marriages',
    rawQueryString: '',
    headers: {},
    isBase64Encoded: base64,
    pathParameters: params,
    body: payload,
    requestContext: {
      accountId: '123456789012',
      apiId: 'api',
      domainName: 'example.com',
      domainPrefix: 'example',
      http: { method: 'POST', path: '/marriages', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'test' },
      requestId: 'req',
      routeKey: 'ANY /marriages',
      stage: '$default',
      time: '',
      timeEpoch: 0,
      authorizer: {
        principalId: '',
        integrationLatency: 0,
        jwt: { claims: sub === null ? {} : { sub }, scopes: [] },
      },
    },
  } as AuthedEvent;
}

export function parse(res: { body?: string }) {
  return JSON.parse(res.body ?? 'null');
}
