import path from 'node:path';

import 'dotenv/config';

function readNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

const env = {
  nodeEnv,
  isProduction,
  isTest,
  port: readNumber(process.env.PORT, 5000),
  // How many reverse proxies sit in front of the app. One nginx container in the
  // demo stack; raise it when another proxy (load balancer, ingress) is added.
  trustProxyHops: readNumber(process.env.TRUST_PROXY_HOPS, 1),
  logLevel: process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: readNumber(process.env.DB_PORT, 3306),
    name: process.env.DB_NAME || 'notes_app',
    user: process.env.DB_USER || 'notes_user',
    password: process.env.DB_PASSWORD || 'notes_pass',
    // MySQL 8.4 defaults to caching_sha2_password. Over a non-TLS socket mysql2
    // refuses the RSA key exchange unless this is enabled explicitly, which
    // breaks fresh local/test databases; production setups should use TLS.
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL
      ? process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
      : !isProduction,
    pool: {
      min: readNumber(process.env.DB_POOL_MIN, 2),
      max: readNumber(process.env.DB_POOL_MAX, 10),
    },
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-secret-change-me-please-32chars',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  // Reserved for upcoming AI features. Nothing reads the key yet; it is only
  // exposed here so a later service can use it without touching config again.
  ai: {
    enabled: process.env.AI_ENABLED === 'true',
    providerApiKey: process.env.AI_PROVIDER_API_KEY || '',
    apiBaseUrl: process.env.AI_API_BASE_URL || 'https://api.openai.com/v1',
    model: process.env.AI_MODEL || 'gpt-4o-mini',
    timeoutMs: readNumber(process.env.AI_TIMEOUT_MS, 15_000),
    // Hard stop on spend: at most this many AI jobs per user per day.
    dailyLimitPerUser: readNumber(process.env.AI_DAILY_LIMIT_PER_USER, 50),
  },
  // Writes (create/update/delete/import/ai actions) allowed per user per minute.
  noteWriteRateLimit: readNumber(process.env.NOTE_WRITE_RATE_LIMIT, 60),
  adminRateLimit: readNumber(process.env.ADMIN_RATE_LIMIT, 30),
  // Where uploaded note images are stored (files are written with random names).
  transcription: {
    provider: process.env.TRANSCRIPTION_PROVIDER || 'auto',
    enabled: process.env.TRANSCRIPTION_ENABLED === 'true',
    apiKey: process.env.TRANSCRIPTION_API_KEY || '',
    apiBaseUrl: process.env.TRANSCRIPTION_API_BASE_URL || 'https://api.openai.com/v1',
    model: process.env.TRANSCRIPTION_MODEL || 'whisper-1',
    language: process.env.TRANSCRIPTION_LANGUAGE || '',
  },
  uploadDir: process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'uploads'),
  // Q3 storage provider; only the local disk provider ships today.
  storageProvider: process.env.STORAGE_PROVIDER || 'local',
  maxAttachmentBytes: 5 * 1024 * 1024,
  maxFileAttachmentBytes: 15 * 1024 * 1024,
  // Password reset emails. Without SMTP_URL the mailer logs the link instead of
  // sending it (development), and never fails the request.
  mailer: {
    smtpUrl: process.env.SMTP_URL || '',
    from: process.env.MAIL_FROM || 'Notes <no-reply@notes.local>',
  },
  passwordResetTtlMinutes: readNumber(process.env.PASSWORD_RESET_TTL_MINUTES, 30),
  // Reminder and notification settings. Email delivery stays off until a sender
  // domain is verified (MAIL_FROM on a domain the mail provider accepts); the
  // worker interval is the fallback poll for due reminders and task summaries.
  notifications: {
    emailEnabled: process.env.EMAIL_NOTIFICATIONS_ENABLED === 'true',
    workerIntervalMs: readNumber(process.env.REMINDER_WORKER_INTERVAL_MS, 60_000),
  },
  emailVerificationTtlMinutes: readNumber(process.env.EMAIL_VERIFICATION_TTL_MINUTES, 24 * 60),
  // When true, password login refuses accounts whose email has not been verified.
  // Default false keeps the existing signup → dashboard flow and demo accounts working.
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  bcryptRounds: readNumber(process.env.BCRYPT_ROUNDS, isTest ? 4 : 12),
  // Supabase Auth is the OAuth identity provider for Google/Facebook.
  // Both values are public client configuration; never put a service-role key here.
  supabase: {
    url: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY || '',
  },
};

// A missing JWT_SECRET is only tolerable in development and test, where the
// built-in fallback is used. Any other environment must supply its own secret.
if (!process.env.JWT_SECRET && !['development', 'test'].includes(nodeEnv)) {
  throw new Error('JWT_SECRET must be set unless NODE_ENV is development or test');
}

if (env.storageProvider !== 'local') {
  throw new Error(`Unsupported STORAGE_PROVIDER "${env.storageProvider}" (supported: local)`);
}

export default env;
