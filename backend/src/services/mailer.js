import nodemailer from 'nodemailer';

import env from '../config/env.js';
import { logger } from '../config/logger.js';

let transport;
let transportUrl;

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
    const text = [
      'Someone asked to reset the password for this MemoSpace account.',
      '',
      `Open this link to choose a new password (valid for ${expiresInMinutes} minutes):`,
      resetUrl,
      '',
      'If you did not ask for this, ignore the email — your password stays unchanged.',
    ].join('\n');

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
      });
      logger.info({ event: 'mail.sent', to, kind: 'password_reset' }, 'password reset email sent');
      return { delivered: true };
    } catch (error) {
      logger.error({ event: 'mail.failed', to, err: error }, 'password reset email failed');
      return { delivered: false };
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
        { event: 'mail.skipped', reason: 'SMTP_URL not configured', kind: 'email_verification' },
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
