#!/usr/bin/env node
import readline from 'node:readline';

import env from '../src/config/env.js';
import { db } from '../src/config/db.js';
import { logger } from '../src/config/logger.js';
import { invalidateUserAuthCache } from '../src/middlewares/authCache.js';
import { hashPassword } from '../src/utils/password.js';

function maskPrompt(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const onData = (char) => {
      if (char === '\n' || char === '\r' || char === '\u0004') {
        process.stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(rl.line.trim());
        rl.close();
      } else if (char === '\u0003') {
        process.exit(1);
      }
    };
    rl.question(question, () => {});
    process.stdin.on('data', onData);
  });
}

export async function seedSuperAdmin({ email, password, name = 'Super Admin', database = db } = {}) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('SUPER_ADMIN_EMAIL is required');
  const existing = await database('users').whereRaw('LOWER(email) = ?', [cleanEmail]).first();
  if (existing) {
    await database('users').where({ id: existing.id }).update({
      role: 'super_admin',
      status: 'active',
      deleted_at: null,
      suspended_until: null,
      suspended_reason: null,
    });
    invalidateUserAuthCache(existing.id);
    return { userId: existing.id, created: false, email: cleanEmail };
  }
  if (!password || String(password).length < 8) {
    throw new Error('A password of at least 8 characters is required to create the first super admin');
  }
  const passwordHash = await hashPassword(String(password));
  const [id] = await database('users').insert({
    name: String(name || 'Super Admin').slice(0, 100),
    email: cleanEmail,
    password_hash: passwordHash,
    role: 'super_admin',
    status: 'active',
  });
  invalidateUserAuthCache(id);
  return { userId: id, created: true, email: cleanEmail };
}

async function main() {
  if (process.argv.includes('--test') && env.isTest) return;
  const email = process.env.SUPER_ADMIN_EMAIL;
  if (!email) {
    console.error('Set SUPER_ADMIN_EMAIL (and SUPER_ADMIN_PASSWORD, or enter it when prompted).');
    process.exit(1);
  }
  const existing = await db('users').whereRaw('LOWER(email) = ?', [email.trim().toLowerCase()]).first();
  let password = process.env.SUPER_ADMIN_PASSWORD;
  if (!existing && !password) {
    password = await maskPrompt('Password for the first super admin (min 8 chars, hidden when interactive): ');
    const confirm = await maskPrompt('Confirm password: ');
    if (password !== confirm) {
      console.error('Passwords do not match.');
      process.exit(1);
    }
  }
  const result = await seedSuperAdmin({ email, password, name: process.env.SUPER_ADMIN_NAME || 'Super Admin' });
  process.stdout.write(`${result.created ? `Created super admin ${result.email} (user #${result.userId}).` : `Promoted existing account ${result.email} (user #${result.userId}) to super_admin.`}\n`);
  logger.info({ event: 'rbac.super_admin_seeded', userId: result.userId, created: result.created }, 'super admin seeded');
  await db.destroy();
}

const invokedDirectly = process.argv[1] && /seedSuperAdmin\.js$/.test(process.argv[1]);
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
