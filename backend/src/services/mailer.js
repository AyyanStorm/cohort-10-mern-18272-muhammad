import nodemailer from 'nodemailer';

import env from '../config/env.js';
import { logger } from '../config/logger.js';

let transport;
let transportUrl;


function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function passwordResetEmailHtml({ resetUrl, expiresInMinutes, currentYear }) {
  const safeUrl = escapeHtml(resetUrl);
  const minutes = Number(expiresInMinutes) || 30;
  const year = currentYear || new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <title>Reset your MemoSpace password</title>
  <style>
    @media only screen and (max-width: 620px) {
      .email-shell { padding: 24px 12px !important; }
      .email-card { padding: 32px 22px !important; border-radius: 16px !important; }
      .email-title { font-size: 28px !important; }
      .email-button a { display: block !important; }
    }
    .email-button a:hover { background-color: #F07A4A !important; }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#111315; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%;">
  <div style="display:none; max-height:0; overflow:hidden; opacity:0; mso-hide:all;">
    A fresh start is one secure link away. Reset your password in just a few clicks.
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#111315" style="background-color:#111315;">
    <tr>
      <td class="email-shell" align="center" style="padding:40px 16px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px; width:100%;">
          <tr>
            <td class="email-card" align="left" bgcolor="#1B1F22" style="background-color:#1B1F22; border:1px solid #2B3034; border-radius:20px; padding:42px 40px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" style="padding-bottom:30px;">
                    <div style="width:64px; height:4px; margin:0 auto 20px; background-color:#E16A3A; border-radius:999px; box-shadow:0 0 28px rgba(225,106,58,0.55);"></div>
                    <div style="font-family:Inter,Arial,sans-serif; font-size:15px; line-height:20px; font-weight:700; letter-spacing:4px; color:#F5F5F5;">MEMOSPACE</div>
                    <div style="font-family:Inter,Arial,sans-serif; font-size:10px; line-height:16px; letter-spacing:2.4px; color:#777E83; padding-top:8px;">YOUR THOUGHTS. YOUR SPACE.</div>
                  </td>
                </tr>
                <tr>
                  <td style="font-family:Inter,Arial,sans-serif;">
                    <h1 class="email-title" style="margin:0 0 12px; font-size:32px; line-height:40px; font-weight:700; color:#F5F5F5;">Forgot your password?</h1>
                    <p style="margin:0 0 22px; font-size:14px; line-height:22px; color:#A1A6AA;">No worries. It happens!</p>
                    <p style="margin:0 0 16px; font-size:15px; line-height:25px; color:#A1A6AA;">We received a request to reset the password associated with your MemoSpace account.</p>
                    <p style="margin:0 0 30px; font-size:15px; line-height:25px; color:#A1A6AA;">Click the button below to securely create a new password and get back to your notes.</p>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding-bottom:30px;">
                    <table role="presentation" class="email-button" cellspacing="0" cellpadding="0" border="0" style="width:100%; max-width:320px;">
                      <tr>
                        <td align="center" bgcolor="#E16A3A" style="border-radius:12px;">
                          <a href="${safeUrl}" target="_blank" style="display:inline-block; width:100%; box-sizing:border-box; padding:15px 24px; font-family:Inter,Arial,sans-serif; font-size:15px; line-height:20px; font-weight:700; color:#FFFFFF; text-decoration:none; border-radius:12px; background-color:#E16A3A; transition:background-color 0.2s ease;">Reset My Password</a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding-bottom:24px;">
                    <h2 style="margin:0 0 10px; font-family:Inter,Arial,sans-serif; font-size:15px; line-height:22px; font-weight:700; color:#F5F5F5;">Your security matters</h2>
                    <p style="margin:0 0 12px; font-family:Inter,Arial,sans-serif; font-size:14px; line-height:23px; color:#A1A6AA;">This password reset link will expire in <strong style="color:#F5F5F5;">${minutes} minutes</strong>.</p>
                    <p style="margin:0; font-family:Inter,Arial,sans-serif; font-size:14px; line-height:23px; color:#A1A6AA;">For security reasons, this link can only be used to reset your password. If it expires, simply request a new password-reset email.</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:22px 0; border-top:1px solid #2B3034;">
                    <h2 style="margin:0 0 10px; font-family:Inter,Arial,sans-serif; font-size:15px; line-height:22px; font-weight:700; color:#F5F5F5;">Having trouble with the button?</h2>
                    <p style="margin:0 0 12px; font-family:Inter,Arial,sans-serif; font-size:14px; line-height:23px; color:#A1A6AA;">Copy and paste the following link into your browser:</p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td bgcolor="#111315" style="background-color:#111315; border:1px solid #2B3034; border-radius:10px; padding:12px 14px;">
                          <a href="${safeUrl}" target="_blank" style="font-family:Inter,Arial,sans-serif; font-size:12px; line-height:19px; color:#F07A4A; text-decoration:none; word-break:break-all;">${safeUrl}</a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:2px;">
                    <h2 style="margin:0 0 10px; font-family:Inter,Arial,sans-serif; font-size:15px; line-height:22px; font-weight:700; color:#F5F5F5;">Didn't request a password reset?</h2>
                    <p style="margin:0 0 12px; font-family:Inter,Arial,sans-serif; font-size:14px; line-height:23px; color:#A1A6AA;">If you didn't request this change, you can safely ignore this email. Your current password will remain unchanged.</p>
                    <p style="margin:0; font-family:Inter,Arial,sans-serif; font-size:14px; line-height:23px; color:#A1A6AA;">For your protection, never share your password-reset link with anyone.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:26px 12px 0; font-family:Inter,Arial,sans-serif;">
              <div style="font-size:13px; line-height:20px; font-weight:700; color:#F5F5F5;">MemoSpace</div>
              <div style="font-size:12px; line-height:19px; color:#A1A6AA; padding-top:2px;">Your notes, organized.</div>
              <div style="font-size:11px; line-height:18px; color:#777E83; padding-top:14px;">© ${year} MemoSpace. All rights reserved.</div>
              <div style="font-size:11px; line-height:18px; color:#777E83; padding-top:4px;">This is an automated security email. Please do not reply to this message.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function getTransport() {
  if (!env.mailer.smtpUrl) return null;
  if (!transport || transportUrl !== env.mailer.smtpUrl) {
    // Bounded timeouts: a misconfigured or unreachable SMTP host must not hold
    // an HTTP request open for minutes.
    transport = nodemailer.createTransport(env.mailer.smtpUrl, {
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    transportUrl = env.mailer.smtpUrl;
  }
  return transport;
}

export const mailer = {
  /**
   * Sends the reset link. Never throws: a mail outage must not turn
   * "forgot password" into a 500, and the caller must not learn whether the
   * address exists.
   */
  async sendPasswordResetEmail({ to, resetUrl, expiresInMinutes }) {
    const subject = 'Reset your MemoSpace password';
    const minutes = Number(expiresInMinutes) || 30;
    const currentYear = new Date().getFullYear();
    const text = [
      'MEMOSPACE',
      'YOUR THOUGHTS. YOUR SPACE.',
      '',
      'Forgot your password?',
      '',
      'No worries. It happens!',
      '',
      'We received a request to reset the password associated with your MemoSpace account.',
      '',
      'Click the link below to securely create a new password and get back to your notes:',
      resetUrl,
      '',
      'Your security matters',
      `This password reset link will expire in ${minutes} minutes.`,
      'For security reasons, this link can only be used to reset your password. If it expires, simply request a new password-reset email.',
      '',
      "Didn't request a password reset?",
      "If you didn't request this change, you can safely ignore this email. Your current password will remain unchanged.",
      'For your protection, never share your password-reset link with anyone.',
      '',
      'MemoSpace',
      'Your notes, organized.',
      `© ${currentYear} MemoSpace. All rights reserved.`,
      'This is an automated security email. Please do not reply to this message.',
    ].join('\n');
    const html = passwordResetEmailHtml({ resetUrl, expiresInMinutes: minutes, currentYear });

    const smtp = getTransport();
    if (!smtp) {
      logger.warn(
        { event: 'mail.skipped', reason: 'SMTP_URL not configured', to },
        'password reset email not sent: SMTP_URL is not configured',
      );
      return { delivered: false };
    }

    try {
      await smtp.sendMail({
        from: env.mailer.from,
        to,
        subject,
        text,
        html,
      });
      logger.info({ event: 'mail.sent', to, kind: 'password_reset' }, 'password reset email sent');
      return { delivered: true };
    } catch (error) {
      logger.error({ event: 'mail.failed', to, err: error }, 'password reset email failed');
      return { delivered: false };
    }
  },

  async sendSupportAccessEmail({ to, reason, expiresAt }) {
    const subject = 'MemoSpace support access notice';
    const text = [
      'An administrator accessed your notes for support.',
      `Reason: ${reason}`,
      `Access expires at: ${new Date(expiresAt).toISOString()}`,
      '',
      'If you did not expect this, contact MemoSpace support.',
    ].join('\n');
    const smtp = getTransport();
    if (!smtp) {
      logger.warn({ event: 'mail.skipped', reason: 'SMTP_URL not configured', to, kind: 'support_access' }, 'support access email not sent: SMTP_URL is not configured');
      return { delivered: false, reason: 'SMTP_URL is not configured' };
    }
    try {
      await smtp.sendMail({ from: env.mailer.from, to, subject, text });
      logger.info({ event: 'mail.sent', to, kind: 'support_access' }, 'support access email sent');
      return { delivered: true };
    } catch (error) {
      logger.error({ event: 'mail.failed', to, err: error, kind: 'support_access' }, 'support access email failed');
      return { delivered: false, reason: 'Mail provider rejected the message' };
    }
  },

  async sendShareInviteEmail({ to, inviterName, resourceLabel, role, inviteUrl }) {
    const subject = `${inviterName} shared “${resourceLabel}” on MemoSpace`;
    const text = [
      `${inviterName} invited you to collaborate on “${resourceLabel}” as ${role}.`,
      '',
      'Open this link to accept the invitation (valid for 7 days):',
      inviteUrl,
      '',
      'If you were not expecting this invitation, you can ignore this email.',
    ].join('\n');
    const smtp = getTransport();
    if (!smtp) {
      logger.warn({ event: 'mail.skipped', reason: 'SMTP_URL not configured', to, kind: 'share_invite' }, 'share invite email not sent');
      return { delivered: false };
    }
    try {
      await smtp.sendMail({ from: env.mailer.from, to, subject, text });
      logger.info({ event: 'mail.sent', to, kind: 'share_invite' }, 'share invite email sent');
      return { delivered: true };
    } catch (error) {
      logger.error({ event: 'mail.failed', to, kind: 'share_invite', err: error }, 'share invite email failed');
      return { delivered: false };
    }
  },

  /**
   * Reminder email. Callers gate this behind EMAIL_NOTIFICATIONS_ENABLED (the
   * verified-sender-domain flag); the job handler records a blocked delivery
   * when the flag is off. Never throws.
   */
  async sendReminderEmail({ to, title, body, url }) {
    const subject = `MemoSpace reminder: ${title}`.slice(0, 200);
    const text = [
      title,
      '',
      body || 'This is your MemoSpace reminder.',
      '',
      url ? `Open MemoSpace: ${url}` : 'Open MemoSpace to view your notifications.',
      '',
      'You are receiving this because email reminders are enabled in your notification preferences.',
    ].join('\n');

    const smtp = getTransport();
    if (!smtp) {
      logger.warn(
        { event: 'mail.skipped', reason: 'SMTP_URL not configured', to, kind: 'reminder' },
        'reminder email not sent: SMTP_URL is not configured',
      );
      return { delivered: false, reason: 'SMTP_URL is not configured' };
    }

    try {
      await smtp.sendMail({
        from: env.mailer.from,
        to,
        subject,
        text,
      });
      logger.info({ event: 'mail.sent', to, kind: 'reminder' }, 'reminder email sent');
      return { delivered: true };
    } catch (error) {
      logger.error({ event: 'mail.failed', to, kind: 'reminder', err: error }, 'reminder email failed');
      return { delivered: false, reason: 'Mail provider rejected the message' };
    }
  },

  /**
   * Sends the email-verification link. Like the reset mailer this never throws
   * and logs the link instead of sending when SMTP is not configured.
   */
  async sendVerificationEmail({ to, verifyUrl, expiresInHours }) {
    const subject = 'Verify your MemoSpace email';
    const text = [
      'Welcome to MemoSpace!',
      '',
      `Open this link to verify your email address (valid for ${expiresInHours} hours):`,
      verifyUrl,
      '',
      'If you did not create this account, you can ignore this email.',
    ].join('\n');

    const smtp = getTransport();
    if (!smtp) {
      logger.warn(
        { event: 'mail.skipped', reason: 'SMTP_URL not configured', to, kind: 'email_verification' },
        'verification email not sent: SMTP_URL is not configured',
      );
      return { delivered: false };
    }

    try {
      await smtp.sendMail({ from: env.mailer.from, to, subject, text });
      logger.info({ event: 'mail.sent', to, kind: 'email_verification' }, 'verification email sent');
      return { delivered: true };
    } catch (error) {
      logger.error({ event: 'mail.failed', to, err: error }, 'verification email failed');
      return { delivered: false };
    }
  },

};

export default mailer;
