import type { CustomMessageTriggerEvent } from 'aws-lambda';
import { beforeEach, describe, expect, it } from 'vitest';
import { handler } from '../src/handlers/auth/custom-message';
import { greetingName } from '../src/lib/email';

const send = async (triggerSource: string, name?: string) => {
  const event = {
    triggerSource,
    request: { userAttributes: name === undefined ? {} : { name }, codeParameter: '{####}', usernameParameter: null },
    response: { smsMessage: null, emailMessage: null, emailSubject: null },
  } as unknown as CustomMessageTriggerEvent;
  return (await handler(event)).response;
};

beforeEach(() => {
  process.env.SITE_URL = 'https://mandap.example';
});

describe('code emails', () => {
  it('styles the sign-up email and leaves the code for Cognito to fill in', async () => {
    const r = await send('CustomMessage_SignUp', 'Priya Sharma');
    expect(r.emailSubject).toBe('Your Mandap verification code');
    expect(r.emailMessage).toContain('Namaste Priya,');
    expect(r.emailMessage).toContain('24 hours');
    expect(r.emailMessage).toContain('https://mandap.example/email-logo.png');
    expect(r.emailMessage!.split('{####}')).toHaveLength(2);
  });

  it('uses the same email when the code is sent again', async () => {
    expect((await send('CustomMessage_ResendCode')).emailMessage).toBe((await send('CustomMessage_SignUp')).emailMessage);
  });

  it('has its own words for a password reset', async () => {
    const r = await send('CustomMessage_ForgotPassword');
    expect(r.emailSubject).toBe('Reset your Mandap password');
    expect(r.emailMessage).toContain('1 hour');
    expect(r.emailMessage).toContain('Namaste,');
  });

  it("leaves Cognito's other emails alone", async () => {
    expect((await send('CustomMessage_AdminCreateUser')).emailMessage).toBeNull();
  });

  it('stays under the 20,000 characters Cognito allows', async () => {
    for (const t of ['CustomMessage_SignUp', 'CustomMessage_ForgotPassword']) {
      expect((await send(t, 'Priya')).emailMessage!.length).toBeLessThan(20_000);
    }
  });

  it('never puts links, HTML or messages from a name into the email', async () => {
    for (const bad of ['<a', 'http://evil.example', 'evil.com', 'a@b.c', '&lt;b', '', '   ', 'x'.repeat(31)]) {
      expect(greetingName(bad)).toBeNull();
    }
    expect(greetingName('ప్రియ శర్మ')).toBe('ప్రియ');
    const r = await send('CustomMessage_SignUp', 'Win money at evil.com');
    expect(r.emailMessage).toContain('Namaste Win,');
    expect(r.emailMessage).not.toContain('evil.com');
  });
});
