/**
 * The emails Cognito sends with a one-time code, in the look of the website.
 * Email apps ignore style sheets and many newer CSS features, so this is plain tables with inline styles.
 */

export interface CodeEmail {
  subject: string;
  html: string;
}

export type CodeEmailKind = 'verify' | 'reset';

const COLOR = {
  maroon: '#7a1f2b',
  gold: '#e9a93a',
  marigold: '#d9702b',
  cream: '#fbf5e9',
  card: '#fffdf8',
  line: '#ecdcc0',
  text: '#3b1a17',
  muted: '#7d6258',
} as const;

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const COPY = {
  verify: {
    subject: 'Your Mandap verification code',
    preview: 'One step left: confirm your email to start using Mandap.',
    title: 'Welcome to Mandap',
    text: 'You are one step away. Enter this code on the sign-up page to confirm your email.',
    label: 'Your verification code',
    valid: 'This code works for 24 hours.',
    ignore: 'If you did not sign up for Mandap, you can ignore this email. No account will be opened without the code.',
  },
  reset: {
    subject: 'Reset your Mandap password',
    preview: 'Use this code to choose a new password.',
    title: 'Reset your password',
    text: 'Enter this code on the reset page, then choose a new password.',
    label: 'Your reset code',
    valid: 'This code works for 1 hour.',
    ignore: 'If you did not ask for this, you can ignore this email. Your password stays the same.',
  },
} as const;

/**
 * The first name, or null. People type their own name at sign-up and may enter someone else's email address,
 * so only letters are let through: no links, HTML or messages can be sent to a stranger this way.
 */
export function greetingName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const first = name.trim().split(/\s+/)[0] ?? '';
  return /^[\p{L}\p{M}'’-]{1,30}$/u.test(first) ? first.replace(/'/g, '&#39;') : null;
}

/** A toran: the string of marigolds hung over a mandap. */
function garland(): string {
  const dots = Array.from({ length: 15 }, (_, i) => {
    const size = i % 2 === 0 ? 12 : 8;
    const color = i % 2 === 0 ? COLOR.gold : COLOR.marigold;
    return `<td align="center" valign="top" style="padding:0 3px;"><div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};font-size:0;line-height:0;">&nbsp;</div></td>`;
  }).join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>${dots}</tr></table>`;
}

/** code is Cognito's placeholder ("{####}"); Cognito puts the real code there when it sends the email. */
export function codeEmail(kind: CodeEmailKind, code: string, name: unknown, siteUrl: string): CodeEmail {
  const copy = COPY[kind];
  const first = greetingName(name);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${copy.subject}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.cream};">
<div style="display:none;max-height:0;overflow:hidden;">${copy.preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.cream}" style="background:${COLOR.cream};">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:${COLOR.card};border:1px solid ${COLOR.line};border-radius:18px;overflow:hidden;">
<tr><td align="center" bgcolor="${COLOR.maroon}" style="background:${COLOR.maroon};padding:30px 24px 20px;">
<img src="${siteUrl}/email-logo.png" width="60" height="60" alt="" style="display:block;border:1px solid ${COLOR.gold};border-radius:15px;">
<div style="padding-top:12px;font-family:${SERIF};font-size:28px;font-weight:bold;color:${COLOR.cream};">Mandap</div>
<div style="padding-top:4px;font-family:${SANS};font-size:13px;color:${COLOR.gold};">Wedding seating planner</div>
</td></tr>
<tr><td style="background:${COLOR.gold};height:3px;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:10px 12px 0;">${garland()}</td></tr>
<tr><td align="center" style="padding:24px 28px 8px;font-family:${SANS};color:${COLOR.text};">
<div style="font-size:15px;color:${COLOR.muted};">Namaste${first ? ` ${first}` : ''},</div>
<h1 style="margin:8px 0 12px;font-family:${SERIF};font-size:26px;line-height:1.25;color:${COLOR.text};">${copy.title}</h1>
<p style="margin:0;font-size:15px;line-height:1.6;">${copy.text}</p>
</td></tr>
<tr><td align="center" style="padding:18px 28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOR.cream};border:2px dashed ${COLOR.gold};border-radius:14px;">
<tr><td align="center" style="padding:18px 8px 20px;">
<div style="font-family:${SANS};font-size:13px;color:${COLOR.muted};">${copy.label}</div>
<div style="padding-top:8px;font-family:'Courier New', Courier, monospace;font-size:36px;line-height:1.2;font-weight:bold;letter-spacing:8px;color:${COLOR.maroon};">${code}</div>
</td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:0 28px 26px;font-family:${SANS};font-size:14px;line-height:1.6;color:${COLOR.text};">
${copy.valid} Never share it with anyone, even if they say they are from Mandap.
</td></tr>
<tr><td align="center" style="padding:18px 28px 24px;border-top:1px solid ${COLOR.line};font-family:${SANS};font-size:12px;line-height:1.6;color:${COLOR.muted};">
${copy.ignore}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return { subject: copy.subject, html };
}
