import type { CustomMessageTriggerEvent } from 'aws-lambda';
import { codeEmail, type CodeEmailKind } from '../../lib/email';

/** Which of Cognito's emails we style. Any other kind keeps Cognito's own text. */
const KINDS: Partial<Record<string, CodeEmailKind>> = {
  CustomMessage_SignUp: 'verify',
  CustomMessage_ResendCode: 'verify',
  CustomMessage_ForgotPassword: 'reset',
};

/** Cognito calls this before it sends an email. Failing here would stop the sign-up, so it never throws. */
export async function handler(event: CustomMessageTriggerEvent): Promise<CustomMessageTriggerEvent> {
  try {
    const kind = KINDS[event.triggerSource];
    const code = event.request.codeParameter;
    if (kind && code) {
      const email = codeEmail(kind, code, event.request.userAttributes?.name, process.env.SITE_URL ?? '');
      event.response.emailSubject = email.subject;
      event.response.emailMessage = email.html;
    }
  } catch (err) {
    console.error('Could not style the email; Cognito sends its own', err);
  }
  return event;
}
